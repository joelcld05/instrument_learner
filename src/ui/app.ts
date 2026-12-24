import { createDetector, type Reading } from '../audio/detector.ts';
import { type Mic, MicError, openMic } from '../audio/mic.ts';
import { encodeWav } from '../audio/wav.ts';
import { APP_NAME, MAX_RECORDING_SECONDS } from '../config.ts';
import {
  A4_DEFAULT,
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
import { addScore, listScores, removeScore, type StoredScore } from '../storage/library.ts';
import { LIMITS, loadSettings, saveSetting } from '../storage/settings.ts';
import { createFingerboard, drawFingerboard } from './fingerboard.ts';
import { icon, STATUS_ICONS, setLabel } from './icon.ts';
import { createScoreView } from './score-view.ts';
import { createTunerPanel } from './tuner-panel.ts';

/** Prefijo de las partituras propias en la lista; detrás va su id en la biblioteca. */
const OWN_SCORE = 'own:';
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
  const saved = loadSettings(base.id);
  const detection = {
    ...base.detection,
    toleranceCents: saved.toleranceCents ?? base.detection.toleranceCents,
    stableMs: saved.stableMs ?? base.detection.stableMs,
    sustain: saved.sustain ?? base.detection.sustain,
  };
  const profile = { ...base, detection };
  let naming: NoteNaming = saved.naming ?? 'solfege';
  let a4 = saved.a4 ?? A4_DEFAULT;
  /** Negras por minuto: con la duración escrita da el tiempo que hay que sostener cada nota. */
  let tempo = saved.tempo ?? 60;

  let xml = '';
  let library: StoredScore[] = [];
  /** Lección o partitura abierta: id de la lección, o OWN_SCORE + id de la biblioteca. */
  let current = lessonsFor(base.id)[0]?.id ?? '';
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
    lessons: byId<HTMLDialogElement>('lessons'),
    lessonList: byId('lesson-list'),
    picker: byId<HTMLButtonElement>('picker'),
    level: byId('level'),
    settings: byId<HTMLDialogElement>('settings'),
    openSettings: byId<HTMLButtonElement>('open-settings'),
    lessonBar: byId<HTMLProgressElement>('lesson-bar'),
    file: byId<HTMLInputElement>('file'),
    viewPractice: byId<HTMLButtonElement>('view-practice'),
    viewTuner: byId<HTMLButtonElement>('view-tuner'),
    practicePanel: byId('practice-panel'),
    tunerPanel: byId('tuner-panel'),
    partField: byId('part-field'),
    part: byId<HTMLSelectElement>('part'),
    error: byId('error'),
    warnings: byId('warnings'),
    start: byId<HTMLButtonElement>('start'),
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
  for (const node of document.querySelectorAll<HTMLElement>('[data-i18n-label]')) {
    node.setAttribute('aria-label', t(node.dataset.i18nLabel as MessageKey));
  }
  for (const node of document.querySelectorAll<HTMLElement>('[data-i18n-title]')) {
    node.title = t(node.dataset.i18nTitle as MessageKey);
  }

  function renderProgress(scroll = false): void {
    const running = mic !== null;
    el.start.disabled = opening || !part;
    const resume = index() > 0 && !finished();
    if (running) setLabel(el.start, 'pause', t('control.pause'));
    else setLabel(el.start, 'play', t(resume ? 'control.resume' : 'control.start'));
    el.lessonBar.value = total() ? index() / total() : 0;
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
      setLabel(el.status, '', '');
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
    setLabel(el.status, STATUS_ICONS[result.status], t(`tuning.${result.status}`));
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
    const opened = score.parts[partIndex];
    part = opened;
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
      if (part !== opened) return; // se ha abierto otra mientras se dibujaba esta
      showError(error);
    }
    renderProgress();
  }

  async function openLesson(id: string): Promise<void> {
    current = id;
    renderLessons();
    const own = library.find((other) => OWN_SCORE + other.id === id);
    try {
      if (own) {
        el.level.textContent = t('library.title');
        return await openScore(own.xml, '');
      }
      const lesson = lessonsFor(profile.id).find((l) => l.id === id);
      if (!lesson) return;
      const text = await loadLesson(profile.id, lesson);
      if (current !== id) return; // se ha elegido otra mientras cargaba
      el.level.textContent = t('lesson.level', { level: lesson.level });
      await openScore(text, localized(lesson.title));
    } catch (error) {
      showError(error);
    }
  }

  async function openFile(): Promise<void> {
    const file = el.file.files?.[0];
    if (!file) return;
    try {
      const text = await readScoreFile(file);
      await openScore(text, ''); // si no es válida falla aquí y no se guarda
      let id: number;
      try {
        id = await addScore(file.name, text);
        // Pide al navegador que no borre la biblioteca si le falta espacio.
        void navigator.storage?.persist?.().catch(() => {});
      } catch (error) {
        console.error(error);
        id = -Date.now(); // solo para esta sesión
        setText(el.error, t('library.notSaved'));
      }
      if (!library.some((own) => own.id === id)) library.push({ id, name: file.name, xml: text });
      current = OWN_SCORE + id;
      el.level.textContent = t('library.title');
      renderLessons();
    } catch (error) {
      showError(error);
    } finally {
      el.file.value = ''; // permite volver a elegir el mismo archivo
    }
  }

  async function removeOwn(own: StoredScore): Promise<void> {
    if (!confirm(t('library.confirm', { name: own.name }))) return;
    try {
      if (own.id > 0) await removeScore(own.id);
    } catch (error) {
      console.error(error);
      el.lessons.close();
      setText(el.error, t('library.error'));
      return;
    }
    library = library.filter((other) => other !== own);
    if (current === OWN_SCORE + own.id) await openLesson(lessonsFor(profile.id)[0].id);
    else renderLessons();
  }

  /** Lista para elegir: las lecciones por nivel y, al final, la biblioteca del usuario. */
  function renderLessons(): void {
    const item = (id: string, title: string, own?: StoredScore) => {
      const row = document.createElement('li');
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'lesson';
      open.dataset.id = id;
      if (id === current) open.setAttribute('aria-current', 'true');
      const label = document.createElement('span');
      label.textContent = title;
      open.append(icon(id === current ? 'check' : 'music'), label);
      open.addEventListener('click', () => {
        el.lessons.close();
        void openLesson(id);
      });
      row.append(open);
      if (own) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'round';
        remove.setAttribute('aria-label', t('library.remove', { name: own.name }));
        remove.append(icon('trash'));
        remove.addEventListener('click', () => void removeOwn(own));
        row.append(remove);
      }
      return row;
    };
    const group = (title: string, rows: HTMLElement[]) => {
      const section = document.createElement('section');
      const heading = document.createElement('h3');
      heading.textContent = title;
      const list = document.createElement('ul');
      list.append(...rows);
      section.append(heading, list);
      return section;
    };
    const lessons = lessonsFor(profile.id);
    const groups = [...new Set(lessons.map((lesson) => lesson.level))].map((level) =>
      group(
        t('lesson.level', { level }),
        lessons
          .filter((lesson) => lesson.level === level)
          .map((lesson) => item(lesson.id, localized(lesson.title))),
      ),
    );
    if (library.length) {
      const rows = library.map((own) => item(OWN_SCORE + own.id, own.name, own));
      groups.push(group(t('library.title'), rows));
    }
    el.lessonList.replaceChildren(...groups);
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
      if (el.practicePanel.hidden) {
        opened.close(); // se ha ido al afinador antes de dar el permiso
      } else {
        detector = createDetector(opened.sampleRate, profile);
        mic = opened;
      }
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

  const tunerPanel = createTunerPanel(el.tunerPanel, {
    profile,
    a4: () => a4,
    naming: () => naming,
    onError: showError,
  });

  /** Solo una vista escucha a la vez: al cambiar se cierra el micrófono de la otra. */
  function showView(tuner: boolean): void {
    stop();
    tunerPanel.stop();
    setText(el.error, '');
    el.practicePanel.hidden = tuner;
    el.tunerPanel.hidden = !tuner;
    el.viewPractice.setAttribute('aria-pressed', String(!tuner));
    el.viewTuner.setAttribute('aria-pressed', String(tuner));
  }
  el.viewPractice.addEventListener('click', () => showView(false));
  el.viewTuner.addEventListener('click', () => showView(true));

  function numberSetting(
    input: HTMLInputElement,
    key: keyof typeof LIMITS,
    value: number,
    apply: (value: number) => void,
  ): void {
    const [min, max] = LIMITS[key];
    input.min = String(min);
    input.max = String(max);
    input.value = String(value);
    input.addEventListener('change', () => {
      const clamped = Math.max(min, Math.min(max, Number(input.value) || value));
      input.value = String(clamped);
      apply(clamped);
      saveSetting(profile.id, key, clamped);
      renderTuner();
      tunerPanel.refresh();
    });
  }

  numberSetting(el.a4, 'a4', a4, (value) => {
    a4 = value;
  });
  numberSetting(el.tolerance, 'toleranceCents', detection.toleranceCents, (value) => {
    detection.toleranceCents = value;
  });
  numberSetting(el.stable, 'stableMs', detection.stableMs, (value) => {
    detection.stableMs = value;
  });
  numberSetting(el.tempo, 'tempo', tempo, (value) => {
    tempo = value;
  });
  el.sustain.checked = detection.sustain;
  el.sustain.addEventListener('change', () => {
    detection.sustain = el.sustain.checked;
    saveSetting(profile.id, 'sustain', detection.sustain);
  });
  el.showFingerboard.checked = saved.showFingerboard ?? true;
  el.showFingerboard.addEventListener('change', () => {
    saveSetting(profile.id, 'showFingerboard', el.showFingerboard.checked);
    renderFingerboard();
  });
  el.names.value = naming;
  el.names.addEventListener('change', () => {
    naming = el.names.value as NoteNaming;
    saveSetting(profile.id, 'naming', naming);
    renderTuner();
    renderFingerboard();
    tunerPanel.refresh();
  });

  el.start.addEventListener('click', () => (mic ? stop() : void start()));
  el.restart.addEventListener('click', restart);
  el.skip.addEventListener('click', skip);
  el.picker.addEventListener('click', () => el.lessons.showModal());
  el.openSettings.addEventListener('click', () => el.settings.showModal());
  for (const dialog of [el.lessons, el.settings]) {
    // Se cierra con su botón, con Escape (nativo) o tocando fuera.
    dialog.addEventListener('click', (event) => {
      const target = event.target as Element;
      if (target === dialog || target.closest('[data-close]')) dialog.close();
    });
  }
  el.file.addEventListener('change', () => void openFile());
  el.part.addEventListener('change', () => void openPart(Number(el.part.value)));
  el.record.addEventListener('change', () => {
    if (!el.record.checked) offerDownloads();
  });

  renderProgress();
  void openLesson(current);
  // La biblioteca llega después: si el navegador bloquea IndexedDB, las lecciones funcionan igual.
  listScores()
    .then((scores) => {
      const added = library.filter((own) => !scores.some((other) => other.id === own.id));
      library = [...scores, ...added];
      renderLessons();
    })
    .catch(console.error);
}
