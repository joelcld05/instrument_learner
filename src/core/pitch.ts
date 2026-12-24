// Conversión entre frecuencia, nota MIDI (con decimales) y cents, y nombres de nota.

export const A4_DEFAULT = 440;
export const A4_MIN = 430;
export const A4_MAX = 450;

export function midiToFreq(midi: number, a4 = A4_DEFAULT): number {
  return a4 * 2 ** ((midi - 69) / 12);
}

export function freqToMidi(freq: number, a4 = A4_DEFAULT): number {
  return 69 + 12 * Math.log2(freq / a4);
}

export function centsBetween(freq: number, expectedFreq: number): number {
  return 1200 * Math.log2(freq / expectedFreq);
}

export type Step = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';

/** Nota tal como se escribe: Fa♯4 = { step: 'F', alter: 1, octave: 4 }. Do4 es el MIDI 60. */
export interface Spelling {
  step: Step;
  alter: number;
  octave: number;
}

const SEMITONES: Record<Step, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SOLFEGE: Record<Step, string> = {
  C: 'Do',
  D: 'Re',
  E: 'Mi',
  F: 'Fa',
  G: 'Sol',
  A: 'La',
  B: 'Si',
};
const SHARPS: [Step, number][] = [
  ['C', 0],
  ['C', 1],
  ['D', 0],
  ['D', 1],
  ['E', 0],
  ['F', 0],
  ['F', 1],
  ['G', 0],
  ['G', 1],
  ['A', 0],
  ['A', 1],
  ['B', 0],
];

export function isStep(value: string): value is Step {
  return value in SEMITONES;
}

export function spellingToMidi({ step, alter, octave }: Spelling): number {
  return 12 * (octave + 1) + SEMITONES[step] + alter;
}

/** Nombre por altura, con sostenidos. Úsalo solo cuando no haya una nota escrita que mostrar. */
export function midiToSpelling(midi: number): Spelling {
  const m = Math.round(midi);
  const [step, alter] = SHARPS[((m % 12) + 12) % 12];
  return { step, alter, octave: Math.floor(m / 12) - 1 };
}

export type NoteNaming = 'solfege' | 'letters' | 'hidden';

export function noteName(spelling: Spelling, naming: NoteNaming): string {
  if (naming === 'hidden') return '';
  const base = naming === 'solfege' ? SOLFEGE[spelling.step] : spelling.step;
  const alter = Math.round(spelling.alter);
  const accidental = alter > 0 ? '♯'.repeat(alter) : '♭'.repeat(-alter);
  return `${base}${accidental}${spelling.octave}`;
}

export type TuningStatus = 'inTune' | 'high' | 'low' | 'otherHigh' | 'otherLow';

/**
 * Compara la altura tocada con la esperada (ambas en MIDI con decimales).
 * Si es la misma nota, los cents son respecto a la esperada; si es otra, respecto a la más cercana.
 */
export function tuning(
  played: number,
  expected: number | null,
  toleranceCents: number,
): { nearest: number; cents: number; status: TuningStatus } {
  const nearest = Math.round(played);
  if (expected !== null && nearest !== Math.round(expected)) {
    const status = played > expected ? 'otherHigh' : 'otherLow';
    return { nearest, cents: (played - nearest) * 100, status };
  }
  const cents = (played - (expected ?? nearest)) * 100;
  const status = Math.abs(cents) <= toleranceCents ? 'inTune' : cents > 0 ? 'high' : 'low';
  return { nearest, cents, status };
}
