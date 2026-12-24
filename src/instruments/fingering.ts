import type { InstrumentProfile } from './types.ts';

/** Dónde tocar una nota: es una sugerencia, el micrófono no puede comprobarla. */
export interface Fingering {
  /** Índice de la cuerda en `profile.strings` (0 = la más grave). */
  string: number;
  /** Semitonos por encima de la cuerda al aire. */
  semitones: number;
  /** Dedo (0 = cuerda al aire), o null si la nota queda más allá de la primera posición. */
  finger: number | null;
}

/**
 * Digitación más sencilla de una nota que suena: en la cuerda más aguda que la alcanza, de modo
 * que se prefiere la cuerda al aire al cuarto dedo. Devuelve null si el instrumento no tiene
 * cuerdas descritas o la nota queda por debajo de la más grave.
 */
export function suggestFingering(
  soundingMidi: number,
  profile: InstrumentProfile,
): Fingering | null {
  const { strings, fingerboard } = profile;
  if (!strings || !fingerboard) return null;
  const midi = Math.round(soundingMidi);
  const string = strings.findLastIndex((open) => open <= midi);
  if (string < 0) return null;
  const semitones = midi - strings[string];
  return { string, semitones, finger: fingerboard.fingers[semitones] ?? null };
}
