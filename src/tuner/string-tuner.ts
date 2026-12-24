import type { InstrumentProfile } from '../instruments/types.ts';

/** Lecturas (unos 10 ms cada una) cuya mediana se muestra: la aguja no baila. */
const SMOOTHING = 15;
/** Una cuerda muy floja o muy tensa se aleja de su nota: el afinador escucha hasta una quinta más. */
const MARGIN = 7;

export const TUNER_TOLERANCE_CENTS = 5;

/** Perfil para afinar: el mismo instrumento, escuchando también cuerdas muy desafinadas. */
export function tunerProfile(profile: InstrumentProfile): InstrumentProfile {
  const { strings, range } = profile;
  if (!strings) return profile;
  return {
    ...profile,
    range: {
      minMidi: Math.min(range.minMidi, ...strings) - MARGIN,
      maxMidi: Math.max(...strings) + MARGIN,
    },
  };
}

export interface TunerState {
  /** Nota que suena a la que hay que llegar. */
  target: number;
  cents: number;
  status: 'inTune' | 'high' | 'low';
}

/**
 * Suaviza las lecturas y las compara con una cuerda. Sin cuerda elegida usa la más cercana y, si el
 * instrumento no tiene cuerdas, el semitono más cercano.
 */
export function createStringTuner(strings: readonly number[] | undefined) {
  let recent: number[] = [];
  return {
    /** `chosen` es la cuerda elegida (MIDI que suena) o null para detectarla. */
    push(midi: number, chosen: number | null): TunerState {
      recent = [...recent, midi].slice(-SMOOTHING);
      const pitch = recent.toSorted((a, b) => a - b)[recent.length >> 1];
      const target =
        chosen ??
        strings?.reduce((a, b) => (Math.abs(b - pitch) < Math.abs(a - pitch) ? b : a)) ??
        Math.round(pitch);
      const cents = (pitch - target) * 100;
      const status =
        Math.abs(cents) <= TUNER_TOLERANCE_CENTS ? 'inTune' : cents > 0 ? 'high' : 'low';
      return { target, cents, status };
    },
    /** Al cambiar de cuerda o callar, empieza de cero. */
    reset(): void {
      recent = [];
    },
  };
}
