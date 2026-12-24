import { MAX_NOTES } from '../config.ts';
import { isStep, type Spelling, spellingToMidi } from '../core/pitch.ts';
import type { MessageKey } from '../i18n/index.ts';
import type { Clef, InstrumentProfile } from '../instruments/types.ts';

/** Subdivisiones por negra con las que se identifica la posición de una nota en su compás. */
export const TICKS_PER_QUARTER = 960;

/** Dónde está dibujada una nota: compás (por orden en el archivo), posición y altura escrita. */
export interface NoteRef {
  measure: number;
  onsetTicks: number;
  midi: number;
}

/** Una nota que el alumno debe tocar. Se muestra la escrita y se compara la que suena. */
export interface ExpectedNote extends Spelling {
  writtenMidi: number;
  soundingMidi: number;
  /** Duración escrita en negras (las notas ligadas se suman). */
  quarters: number;
  /** Notas dibujadas que representa: más de una si hay notas ligadas. */
  refs: NoteRef[];
}

export interface ScoreWarning {
  key: MessageKey;
  count?: number;
}

export interface ScorePart {
  id: string;
  name: string;
  notes: ExpectedNote[];
  warnings: ScoreWarning[];
}

export interface Score {
  title: string;
  parts: ScorePart[];
}

/** Error con un mensaje traducible, pensado para enseñárselo al usuario. */
export class ScoreError extends Error {
  key: MessageKey;
  constructor(key: MessageKey) {
    super(key);
    this.key = key;
  }
}

const MAX_MEASURES = 20_000;
const MAX_REPEAT_TIMES = 10;

const kids = (el: Element, name: string) =>
  Array.from(el.children).filter((child) => child.localName === name);
const kid = (el: Element | undefined, name: string): Element | undefined =>
  el ? kids(el, name)[0] : undefined;
const num = (el: Element | undefined, fallback = 0): number => {
  const value = Number(el?.textContent);
  return el && Number.isFinite(value) ? value : fallback;
};

/** Analiza el XML sin ejecutar ni insertar nada de su contenido. */
export function parseXml(xml: string): Document {
  // Las entidades propias no hacen falta en MusicXML y son la vía de los ataques de expansión.
  if (/<!ENTITY/i.test(xml)) throw new ScoreError('error.entities');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new ScoreError('error.notXml');
  const root = doc.documentElement.localName;
  if (root === 'score-timewise') throw new ScoreError('error.timewise');
  if (root !== 'score-partwise') throw new ScoreError('error.notMusicXml');
  return doc;
}

interface RawNote extends Spelling {
  midi: number;
  quarters: number;
  onsetTicks: number;
  tieStart: boolean;
  tieStop: boolean;
  /** Semitonos hasta la nota que suena. */
  shift: number;
}

interface Measure {
  notes: RawNote[];
  repeatStart: boolean;
  /** Veces que se toca la sección que termina aquí (0 si no hay barra de repetición). */
  repeatTimes: number;
  /** Casillas de repetición (1.ª, 2.ª…) a las que pertenece, o null. */
  endings: number[] | null;
}

function clefOf(el: Element): Clef | 'other' {
  const sign = `${kid(el, 'sign')?.textContent?.trim()}${num(kid(el, 'line'))}`;
  const clefs: Record<string, Clef> = { G2: 'treble', F4: 'bass', C3: 'alto', C4: 'tenor' };
  return clefs[sign] ?? 'other';
}

/** Orden en que se tocan los compases al desarrollar repeticiones y casillas. */
function playOrder(measures: Measure[]): number[] {
  const order: number[] = [];
  const timesPlayed = new Map<number, number>();
  let sectionStart = 0;
  let pass = 1;
  let lastPass = false;
  for (let i = 0; i < measures.length && order.length < MAX_MEASURES; ) {
    const m = measures[i];
    if (m.repeatStart && sectionStart !== i) {
      sectionStart = i;
      pass = 1;
      lastPass = false;
    }
    if (m.endings && !m.endings.includes(pass)) {
      if (m.repeatTimes) lastPass = true; // dejamos atrás la barra de repetición
      i++;
      continue;
    }
    if (lastPass && !m.endings) {
      // Terminó la última casilla: aquí empieza una sección nueva.
      sectionStart = i;
      pass = 1;
      lastPass = false;
    }
    order.push(i);
    if (m.repeatTimes) {
      const played = (timesPlayed.get(i) ?? 0) + 1;
      timesPlayed.set(i, played);
      if (played < m.repeatTimes) {
        pass = played + 1;
        i = sectionStart;
        continue;
      }
      sectionStart = i + 1;
      pass = 1;
    }
    i++;
  }
  return order;
}

function readPart(partEl: Element, name: string, profile: InstrumentProfile): ScorePart {
  let divisions = 1;
  let shift = profile.transposition;
  let openEnding: number[] | null = null;
  let grace = 0;
  let chords = 0;
  let unpitched = 0;
  let jumps = false;
  const clefs = new Set<Clef | 'other'>();

  const measures = kids(partEl, 'measure').map((measureEl): Measure => {
    const measure: Measure = { notes: [], repeatStart: false, repeatTimes: 0, endings: openEnding };
    const byOnset = new Map<number, RawNote[]>();
    let position = 0;
    let lastOnset = 0;
    let endingCloses = false;
    for (const el of measureEl.children) {
      if (el.localName === 'attributes') {
        divisions = num(kid(el, 'divisions'), divisions) || 1;
        const transpose = kid(el, 'transpose');
        // Si el archivo ya indica la transposición se usa esa, y no la del perfil: nunca las dos.
        if (transpose) {
          shift = num(kid(transpose, 'chromatic')) + 12 * num(kid(transpose, 'octave-change'));
        }
        for (const clef of kids(el, 'clef')) clefs.add(clefOf(clef));
      } else if (el.localName === 'backup') {
        position -= num(kid(el, 'duration'));
      } else if (el.localName === 'forward') {
        position += num(kid(el, 'duration'));
      } else if (el.localName === 'barline') {
        const repeat = kid(el, 'repeat');
        if (repeat?.getAttribute('direction') === 'forward') measure.repeatStart = true;
        if (repeat?.getAttribute('direction') === 'backward') {
          const times = Number(repeat.getAttribute('times')) || 2;
          measure.repeatTimes = Math.max(2, Math.min(MAX_REPEAT_TIMES, Math.round(times)));
        }
        const ending = kid(el, 'ending');
        if (ending?.getAttribute('type') === 'start') {
          const numbers = (ending.getAttribute('number') ?? '').match(/\d+/g)?.map(Number);
          openEnding = numbers?.length ? numbers : null;
          measure.endings = openEnding;
        } else if (ending) {
          endingCloses = true;
        }
      } else if (el.localName === 'direction' || el.localName === 'sound') {
        const sound = el.localName === 'sound' ? el : kid(el, 'sound');
        const marks = ['dacapo', 'dalsegno', 'tocoda', 'fine'];
        if (sound && marks.some((mark) => sound.hasAttribute(mark))) jumps = true;
      } else if (el.localName === 'note') {
        if (kid(el, 'grace')) {
          grace++;
          continue;
        }
        const isChord = Boolean(kid(el, 'chord'));
        const onset = isChord ? lastOnset : position;
        const duration = num(kid(el, 'duration'));
        if (!isChord) {
          lastOnset = position;
          position += duration;
        }
        const pitch = kid(el, 'pitch');
        const step = kid(pitch, 'step')?.textContent?.trim() ?? '';
        if (kid(el, 'cue')) continue;
        if (!pitch || !isStep(step)) {
          if (kid(el, 'unpitched')) unpitched++;
          continue; // silencio
        }
        const spelling = {
          step,
          alter: num(kid(pitch, 'alter')),
          octave: num(kid(pitch, 'octave'), 4),
        };
        const ties = kids(el, 'tie').map((tie) => tie.getAttribute('type'));
        const onsetTicks = Math.round((onset / divisions) * TICKS_PER_QUARTER);
        const note: RawNote = {
          ...spelling,
          midi: spellingToMidi(spelling),
          quarters: duration / divisions,
          onsetTicks,
          tieStart: ties.includes('start'),
          tieStop: ties.includes('stop'),
          shift,
        };
        byOnset.set(onsetTicks, [...(byOnset.get(onsetTicks) ?? []), note]);
      }
    }
    if (endingCloses) openEnding = null;
    // Instrumento monofónico: de las notas simultáneas (acordes, otras voces) queda la más aguda.
    for (const onsetTicks of [...byOnset.keys()].sort((a, b) => a - b)) {
      const group = byOnset.get(onsetTicks) as RawNote[];
      if (group.length > 1) chords++;
      measure.notes.push(group.reduce((top, n) => (n.midi > top.midi ? n : top)));
    }
    return measure;
  });

  const notes: ExpectedNote[] = [];
  let tieOpen = false;
  let truncated = false;
  for (const measureIndex of playOrder(measures)) {
    for (const raw of measures[measureIndex].notes) {
      const ref: NoteRef = { measure: measureIndex, onsetTicks: raw.onsetTicks, midi: raw.midi };
      const previous = notes[notes.length - 1];
      // Ligadura de prolongación (tie): misma altura, una sola nota. Las de expresión (slur) no cuentan.
      if (tieOpen && raw.tieStop && previous?.writtenMidi === raw.midi) {
        previous.refs.push(ref);
        previous.quarters += raw.quarters;
      } else if (notes.length >= MAX_NOTES) {
        truncated = true;
        break;
      } else {
        notes.push({
          step: raw.step,
          alter: raw.alter,
          octave: raw.octave,
          writtenMidi: raw.midi,
          soundingMidi: raw.midi + raw.shift,
          quarters: raw.quarters,
          refs: [ref],
        });
      }
      tieOpen = raw.tieStart;
    }
    if (truncated) break;
  }

  const { minMidi, maxMidi } = profile.range;
  const outOfRange = notes.filter((n) => n.soundingMidi < minMidi || n.soundingMidi > maxMidi);
  const warnings: ScoreWarning[] = [];
  if (truncated) warnings.push({ key: 'warning.truncated', count: MAX_NOTES });
  if (outOfRange.length) warnings.push({ key: 'warning.outOfRange', count: outOfRange.length });
  if (chords) warnings.push({ key: 'warning.chords', count: chords });
  if (grace) warnings.push({ key: 'warning.grace', count: grace });
  if (unpitched) warnings.push({ key: 'warning.unpitched', count: unpitched });
  if ([...clefs].some((clef) => clef === 'other' || !profile.clefs.includes(clef))) {
    warnings.push({ key: 'warning.clef' });
  }
  if (jumps) warnings.push({ key: 'warning.jumps' });
  return { id: partEl.getAttribute('id') ?? '', name, notes, warnings };
}

/** Lee un MusicXML y genera, por cada parte, la secuencia de notas esperadas para el instrumento. */
export function parseMusicXml(xml: string, profile: InstrumentProfile): Score {
  const doc = parseXml(xml);
  const root = doc.documentElement;
  const names = new Map<string, string>();
  for (const scorePart of kids(kid(root, 'part-list') ?? root, 'score-part')) {
    const name = kid(scorePart, 'part-name')?.textContent?.trim() ?? '';
    names.set(scorePart.getAttribute('id') ?? '', name);
  }
  const parts = kids(root, 'part').map((partEl, i) => {
    const id = partEl.getAttribute('id') ?? '';
    return readPart(partEl, names.get(id) || `${i + 1}`, profile);
  });
  if (!parts.some((part) => part.notes.length)) throw new ScoreError('error.noNotes');
  const title =
    kid(kid(root, 'work'), 'work-title')?.textContent?.trim() ||
    kid(root, 'movement-title')?.textContent?.trim() ||
    '';
  return { title, parts };
}

/** Devuelve el MusicXML con una sola parte, para dibujar solo la que se estudia. */
export function extractPart(xml: string, partId: string): string {
  const doc = parseXml(xml);
  const root = doc.documentElement;
  const candidates = [...kids(root, 'part'), ...kids(kid(root, 'part-list') ?? root, 'score-part')];
  for (const el of candidates) if (el.getAttribute('id') !== partId) el.remove();
  return new XMLSerializer().serializeToString(doc);
}
