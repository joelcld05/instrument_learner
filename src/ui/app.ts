import { createDetector, type Reading } from '../audio/detector.ts';
import { type Mic, MicError, openMic } from '../audio/mic.ts';
import { encodeWav } from '../audio/wav.ts';
import { APP_NAME, MAX_RECORDING_SECONDS } from '../config.ts';
import {
  A4_DEFAULT,
  A4_MAX,
  A4_MIN,
  freqToMidi,
  midiToSpelling,
  type NoteNaming,
  noteName,
  tuning,
} from '../core/pitch.ts';
import { localized, type MessageKey, t } from '../i18n/index.ts';
import { suggestFingering } from '../instruments/fingering.ts';
import { instruments } from '../instruments/index.ts';
import { lessonsFor, loadLesson } from '../lessons/index.ts';
import { createMatcher, holdMs, type Matcher } from '../matcher/matcher.ts';
import { readScoreFile } from '../score/load-file.ts';
import {
  extractPart,
  parseMusicXml,
  type Score,
  ScoreError,
  type ScorePart,
} from '../score/musicxml.ts';
import { createFingerboard, drawFingerboard } from './fingerboard.ts';
import { createScoreView } from './score-view.ts';

const OWN_SCORE = 'own';
const NO_SOUND_MS = 6000;

function byId<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

/** Muestra u oculta un mensaje. El texto se pone siempre como texto, nunca como HTML. */
function setText(el: HTMLElement, text: string): void {
  el.textContent = text;
  el.hidden = !text;
}

export function startApp(): void {
  // Con un solo instrumento no hay selector: el perfil activo es el único que existe.
  const base = instruments[0];
  const detection = { ...base.detection };
  const profile = { ...base, detection };
  let naming: NoteNaming = 'solfege';
  let a4 = A4_DEFAULT;
  /** Negras por minuto: con la duración escrita da el tiempo que hay que sostener cada nota. */
  let tempo = 60;

  let xml = '';
  let ownXml = '';
  let score: Score | null = null;
  let part: ScorePart | null = null;
  let matcher: Matcher | null = null;
  let done = new Set<number>();
  let errors = 0;

  let mic: Mic | null = null;
  let opening = false;
  let latest: Reading | null = null;
  let lastVoiced = 0;

  let recorded: Float32Array[] = [];
  let recordedSamples = 0;
  let recordedRate = 0;
  let recordedFrom = 0;
  let downloadUrls: string[] = [];

  const view = createScoreView(byId('score'));
  const el = {
    lesson: byId<HTMLSelectElement>('lesson'),
    file: byId<HTMLInputElement>('file'),
    partField: byId('part-field'),
    part: byId<HTMLSelectElement>('part'),
    error: byId('error'),
    warnings: byId('warnings'),
    start: byId<HTMLButtonElement>('start'),
    pause: byId<HTMLButtonElement>('pause'),
    restart: byId<HTMLButtonElement>('restart'),
    skip: byId<HTMLButtonElement>('skip'),
    progress: byId('progress'),
    hint: byId('hint'),
    expected: byId('expected'),
    detected: byId('detected'),
    zone: byId('zone'),
    needle: byId('needle'),
    cents: byId('cents'),
    status: byId('status'),
    hold: byId<HTMLProgressElement>('hold'),
    tempo: byId<HTMLInputElement>('tempo'),
    sustain: byId<HTMLInputElement>('sustain'),
    fingerboard: byId('fingerboard'),
    fingerboardText: byId('fingerboard-text'),
    showFingerboard: byId<HTMLInputElement>('show-fingerboard'),
    title: byId('title'),
    names: byId<HTMLSelectElement>('names'),
    a4: byId<HTMLInputElement>('a4'),
    tolerance: byId<HTMLInputElement>('tolerance'),
    stable: byId<HTMLInputElement>('stable'),
    diagnosticsIdle: byId('diagnostics-idle'),
    frequency: byId('frequency'),
    clarity: byId('clarity'),
    volume: byId('volume'),
    record: byId<HTMLInputElement>('record'),
    recordStatus: byId('record-status'),
    downloads: byId('downloads'),
    downloadWav: byId<HTMLAnchorElement>('download-wav'),
    downloadJson: byId<HTMLAnchorElement>('download-json'),
  };

  const fingerboardSvg = createFingerboard();
  el.fingerboard.prepend(fingerboardSvg);

  const total = () => part?.notes.length ?? 0;
  const index = () => matcher?.index ?? 0;
  const finished = () => total() > 0 && index() >= total();
  const expectedNote = () => part?.notes[index()] ?? null;

  // ---------- Textos y estado ----------

  document.title = APP_NAME;
  byId('app-name').textContent = APP_NAME;
  byId('instrument').textContent = t(profile.nameKey as MessageKey);
  for (const node of document.querySelectorAll<HTMLElement>('[data-i18n]')) {
    node.textContent = t(node.dataset.i18n as MessageKey);
  }

  function renderProgress(scroll = false): void {
    const running = mic !== null;
    el.start.disabled = running || opening || !part;
    el.start.textContent = t(index() > 0 && !finished() ? 'control.resume' : 'control.start');
    el.pause.disabled = !running;
    el.restart.disabled = !part;
    el.skip.disabled = !part || finished();
    if (!part) {
      el.progress.textContent = t('progress.empty');
    } else if (finished()) {
      el.progress.textContent = t('progress.finished', { hits: done.size, total: total() });
    } else {
      const position = t('progress.position', { current: index() + 1, total: total() });
      el.progress.textContent = `${position} · ${t('progress.errors', { count: errors })}`;
    }
    view.setProgress(index(), done, scroll);
    renderTuner();
    renderFingerboard();
  }

  /** Cuerda y dedo sugeridos para la nota que toca. Es una ayuda: no se comprueba. */
  function renderFingerboard(): void {
    const { strings } = profile;
    const expected = expectedNote();
    el.fingerboard.hidden = !el.showFingerboard.checked || !strings || !expected;
    if (!strings || !expected || el.fingerboard.hidden) return;
    // El nombre de las cuerdas se muestra aunque los nombres de las notas estén ocultos.
    const style = naming === 'hidden' ? 'solfege' : naming;
    const names = strings.map((open) => noteName(midiToSpelling(open), style).replace(/\d+$/, ''));
    const fingering = suggestFingering(expected.soundingMidi, profile);
    drawFingerboard(fingerboardSvg, profile, fingering, names);
    let text = '—';
    if (fingering) {
      const string = names[fingering.string];
      const { finger } = fingering;
      if (finger === 0) text = t('fingerboard.open', { string });
      else if (finger === null) text = t('fingerboard.high', { string });
      else text = t('fingerboard.finger', { string, finger });
    }
    el.fingerboardText.textContent = text;
    fingerboardSvg.setAttribute('aria-label', text);
  }

  function renderTuner(): void {
    const expected = expectedNote();
    el.expected.textContent = (expected && noteName(expected, naming)) || '—';
    const tolerance = Math.min(50, detection.toleranceCents);
    el.zone.style.left = `${50 - tolerance}%`;
    el.zone.style.width = `${2 * tolerance}%`;
    const pitch = mic ? (matcher?.pitch ?? null) : null;
    el.hold.value = mic ? (matcher?.progress ?? 0) : 0;
    el.needle.hidden = pitch === null;
    if (pitch === null) {
      el.detected.textContent = '—';
      el.cents.textContent = '';
      el.status.textContent = '';
      return;
    }
    // Mientras se sostiene una nota ya acertada, la afinación se mide contra ella y no contra la
    // siguiente: si no, la nota recién acertada aparecería como «otra nota».
    const held = matcher?.held ?? null;
    const reference = held === null ? expected : (part?.notes[held] ?? null);
    const result = tuning(pitch, reference?.soundingMidi ?? null, detection.toleranceCents);
    const sameNote = result.status !== 'otherHigh' && result.status !== 'otherLow';
    // Se muestra la nota escrita: la esperada tal cual, o la que suena deshaciendo la transposición.
    const shift = reference
      ? reference.soundingMidi - reference.writtenMidi
      : profile.transposition;
    const spelling = reference && sameNote ? reference : midiToSpelling(result.nearest - shift);
    const cents = Math.round(result.cents);
    el.detected.textContent = noteName(spelling, naming) || '—';
    el.cents.textContent = t('tuner.cents', {
      cents: `${cents > 0 ? '+' : cents < 0 ? '−' : ''}${Math.abs(cents)}`,
    });
    el.status.textContent = t(`tuning.${result.status}`);
    el.status.dataset.status = result.status;
    el.needle.style.left = `${50 + Math.max(-50, Math.min(50, result.cents))}%`;
  }

  function renderDiagnostics(): void {
    el.diagnosticsIdle.hidden = mic !== null;
    const reading = mic ? latest : null;
    el.frequency.textContent = reading?.voiced ? `${reading.freq.toFixed(1)} Hz` : '—';
    el.clarity.textContent = reading ? reading.clarity.toFixed(2) : '—';
    el.volume.textContent = reading ? `${reading.db.toFixed(0)} dB` : '—';
    if (mic && el.record.checked && recordedSamples) {
      const seconds = Math.floor(recordedSamples / recordedRate);
      const full = seconds >= MAX_RECORDING_SECONDS;
      el.recordStatus.textContent = t(full ? 'record.full' : 'record.recording', { seconds });
    }
  }

  /** Refresco de pantalla mientras el micrófono está abierto: una vez por fotograma, no por lectura. */
  function animate(): void {
    if (!mic) return;
    renderTuner();
    renderDiagnostics();
    requestAnimationFrame(animate);
  }

  function showError(error: unknown): void {
    const key = error instanceof ScoreError || error instanceof MicError ? error.key : null;
    if (!key) console.error(error);
    setText(el.error, t(key ?? 'error.render'));
  }

  // ---------- Partitura ----------

  async function openScore(text: string, title: string): Promise<void> {
    stop();
    setText(el.error, '');
    const parsed = parseMusicXml(text, profile);
    xml = text;
    score = parsed;
    el.title.textContent = title || parsed.title || t('score.untitled');
    el.part.replaceChildren(
      ...parsed.parts.map((p, i) => new Option(p.name, String(i), false, false)),
    );
    el.partField.hidden = parsed.parts.length < 2;
    const firstWithNotes = parsed.parts.findIndex((p) => p.notes.length);
    el.part.value = String(firstWithNotes);
    await openPart(firstWithNotes);
  }

  async function openPart(partIndex: number): Promise<void> {
    if (!score) return;
    stop();
    part = score.parts[partIndex];
    const notes = part.notes;
    matcher = createMatcher(
      notes.map((note) => note.soundingMidi),
      detection,
      (i) => holdMs(notes[i].quarters, tempo, detection),
    );
    done = new Set();
    errors = 0;
    resetRecording();
    el.warnings.replaceChildren(
      ...part.warnings.map((warning) => {
        const item = document.createElement('li');
        item.textContent = t(warning.key, { count: warning.count ?? 0 });
        return item;
      }),
    );
    el.warnings.hidden = part.warnings.length === 0;
    const single = score.parts.length > 1 ? extractPart(xml, part.id) : xml;
    try {
      await view.show(single, part.notes);
    } catch (error) {
      showError(error);
    }
    renderProgress();
  }

  async function openLesson(): Promise<void> {
    try {
      if (el.lesson.value === OWN_SCORE) return await openScore(ownXml, '');
      const lesson = lessonsFor(profile.id).find((l) => l.id === el.lesson.value);
      if (lesson) await openScore(await loadLesson(profile.id, lesson), localized(lesson.title));
    } catch (error) {
      showError(error);
    }
  }

  async function openFile(): Promise<void> {
    const file = el.file.files?.[0];
    if (!file) return;
    try {
      const text = await readScoreFile(file);
      await openScore(text, '');
      ownXml = text;
      let option = el.lesson.querySelector<HTMLOptionElement>(`option[value="${OWN_SCORE}"]`);
      if (!option) {
        option = new Option('', OWN_SCORE);
        el.lesson.append(option);
      }
      option.textContent = t('file.own', { name: file.name });
      el.lesson.value = OWN_SCORE;
    } catch (error) {
      showError(error);
    } finally {
      el.file.value = ''; // permite volver a elegir el mismo archivo
    }
  }

  // ---------- Práctica ----------

  function onReading(reading: Reading): void {
    latest = reading;
    if (reading.voiced) lastVoiced = reading.t;
    const silent = reading.t - lastVoiced > NO_SOUND_MS;
    if (silent === el.hint.hidden) setText(el.hint, silent ? t('mic.noSound') : '');
    if (!matcher) return;
    const midi = reading.voiced ? freqToMidi(reading.freq, a4) : null;
    for (const event of matcher.push({ t: reading.t, midi, db: reading.db })) {
      if (event.type === 'hit') done.add(event.index);
      if (event.type === 'miss') errors++;
      if (event.type === 'finished') stop();
      renderProgress(event.type === 'hit');
    }
  }

  async function start(): Promise<void> {
    if (mic || opening || !part || !matcher) return;
    if (finished()) restart();
    opening = true;
    setText(el.error, '');
    renderProgress();
    try {
      let detector: ReturnType<typeof createDetector> | null = null;
      const opened = await openMic((block) => {
        record(block);
        detector?.push(block, onReading);
      });
      detector = createDetector(opened.sampleRate, profile);
      mic = opened;
      latest = null;
      lastVoiced = 0;
      recordedRate = opened.sampleRate;
      requestAnimationFrame(animate);
    } catch (error) {
      showError(error);
    }
    opening = false;
    renderProgress();
  }

  /** Cierra el micrófono. Pausar y terminar son lo mismo: fuera de la práctica no se escucha. */
  function stop(): void {
    if (!mic) return;
    mic.close();
    mic = null;
    matcher?.silence();
    setText(el.hint, '');
    offerDownloads();
    renderProgress();
    renderDiagnostics();
  }

  function restart(): void {
    matcher?.reset();
    done = new Set();
    errors = 0;
    resetRecording();
    renderProgress(true);
  }

  function skip(): void {
    matcher?.skip();
    if (finished()) stop();
    renderProgress(true);
  }

  // ---------- Grabación de prueba (solo si el usuario la activa) ----------

  function record(block: Float32Array): void {
    if (!el.record.checked || !mic) return;
    if (recordedSamples >= MAX_RECORDING_SECONDS * recordedRate) return;
    if (!recordedSamples) recordedFrom = index();
    recorded.push(block);
    recordedSamples += block.length;
  }

  function resetRecording(): void {
    recorded = [];
    recordedSamples = 0;
    for (const url of downloadUrls) URL.revokeObjectURL(url);
    downloadUrls = [];
    el.downloads.hidden = true;
    el.recordStatus.textContent = '';
  }

  function offerDownloads(): void {
    if (!recordedSamples || !part) return;
    for (const url of downloadUrls) URL.revokeObjectURL(url);
    const samples = new Float32Array(recordedSamples);
    let offset = 0;
    for (const block of recorded) {
      samples.set(block, offset);
      offset += block.length;
    }
    const expected = part.notes.slice(recordedFrom).map((note, i) => ({
      name: noteName(note, 'solfege'),
      writtenMidi: note.writtenMidi,
      soundingMidi: note.soundingMidi,
      quarters: note.quarters,
      recognizedLive: done.has(recordedFrom + i),
    }));
    const data = {
      format: 1,
      instrument: profile.id,
      a4,
      tempo,
      sampleRate: recordedRate,
      title: el.title.textContent,
      detection,
      expected,
    };
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
    const name = `prueba-${profile.id}-${stamp}`;
    const wav = URL.createObjectURL(
      new Blob([encodeWav(samples, recordedRate)], { type: 'audio/wav' }),
    );
    const json = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
    );
    downloadUrls = [wav, json];
    el.downloadWav.href = wav;
    el.downloadWav.download = `${name}.wav`;
    el.downloadJson.href = json;
    el.downloadJson.download = `${name}.json`;
    el.downloads.hidden = false;
    const seconds = Math.round(recordedSamples / recordedRate);
    el.recordStatus.textContent = t('record.ready', { seconds });
  }

  // ---------- Controles ----------

  function numberSetting(
    input: HTMLInputElement,
    value: number,
    apply: (value: number) => void,
  ): void {
    input.value = String(value);
    input.addEventListener('change', () => {
      const typed = Number(input.value);
      const clamped = Math.max(Number(input.min), Math.min(Number(input.max), typed || value));
      input.value = String(clamped);
      apply(clamped);
      renderTuner();
    });
  }

  el.a4.min = String(A4_MIN);
  el.a4.max = String(A4_MAX);
  numberSetting(el.a4, a4, (value) => {
    a4 = value;
  });
  numberSetting(el.tolerance, detection.toleranceCents, (value) => {
    detection.toleranceCents = value;
  });
  numberSetting(el.stable, detection.stableMs, (value) => {
    detection.stableMs = value;
  });
  numberSetting(el.tempo, tempo, (value) => {
    tempo = value;
  });
  el.sustain.checked = detection.sustain;
  el.sustain.addEventListener('change', () => {
    detection.sustain = el.sustain.checked;
  });
  el.showFingerboard.addEventListener('change', renderFingerboard);
  el.names.addEventListener('change', () => {
    naming = el.names.value as NoteNaming;
    renderTuner();
    renderFingerboard();
  });

  el.start.addEventListener('click', () => void start());
  el.pause.addEventListener('click', stop);
  el.restart.addEventListener('click', restart);
  el.skip.addEventListener('click', skip);
  el.lesson.addEventListener('change', () => void openLesson());
  el.file.addEventListener('change', () => void openFile());
  el.part.addEventListener('change', () => void openPart(Number(el.part.value)));
  el.record.addEventListener('change', () => {
    if (!el.record.checked) offerDownloads();
  });

  el.lesson.replaceChildren(
    ...lessonsFor(profile.id).map((lesson) => {
      const level = t('lesson.level', { level: lesson.level });
      return new Option(`${level} · ${localized(lesson.title)}`, lesson.id);
    }),
  );
  renderProgress();
  void openLesson();
}
