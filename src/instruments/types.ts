export type Clef = 'treble' | 'bass' | 'alto' | 'tenor';

/** Parámetros de reconocimiento. Son valores de partida: hay que ajustarlos con grabaciones reales. */
export interface DetectionParams {
  /** Desviación máxima, en cents, para dar una nota por buena. */
  toleranceCents: number;
  /** Tiempo que la nota debe mantenerse estable para contar. */
  stableMs: number;
  /** Claridad mínima (0–1) de la lectura de altura. */
  clarityMin: number;
  /** Volumen mínimo en dBFS. Por debajo se considera silencio. */
  minDb: number;
  /** Ventana de análisis. Debe abarcar varios periodos de la nota más grave. */
  windowMs: number;
  /** Tiempo que debe sostenerse una nota equivocada para contarla como error. */
  wrongNoteMs: number;
  /** Caída y subida de volumen, en dB, que cuenta como nuevo ataque de la misma nota. */
  reattackDipDb: number;
  /** Silencio mínimo que cuenta como nuevo ataque. */
  reattackGapMs: number;
}

/**
 * Perfil de datos de un instrumento. El motor (audio, score, matcher, ui) solo conoce esta forma.
 * Las lecciones del instrumento viven en `src/lessons/<id>/`.
 */
export interface InstrumentProfile {
  id: string;
  /** Clave de traducción del nombre. */
  nameKey: string;
  /** Registro en notas MIDI que suenan (no escritas). */
  range: { minMidi: number; maxMidi: number };
  clefs: Clef[];
  /** Semitonos entre la nota escrita y la que suena: suena = escrita + transposition. */
  transposition: number;
  /** Cuerdas al aire en MIDI que suena, de grave a aguda. */
  strings?: number[];
  polyphonic: boolean;
  detection: DetectionParams;
}
