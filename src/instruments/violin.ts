import type { InstrumentProfile } from './types.ts';

export const violin: InstrumentProfile = {
  id: 'violin',
  nameKey: 'instrument.violin',
  range: { minMidi: 55, maxMidi: 105 }, // Sol3 (196 Hz) – La7 (3520 Hz)
  clefs: ['treble'],
  transposition: 0,
  strings: [55, 62, 69, 76], // Sol3, Re4, La4, Mi5
  // Primera posición: 1.er dedo a un tono, 2.º bajo o alto, 3.º, y 4.º a una quinta de la cuerda.
  fingerboard: { fingers: [0, 1, 1, 2, 2, 3, 3, 4], guides: [2, 4, 5, 7] },
  polyphonic: false,
  detection: {
    toleranceCents: 35,
    stableMs: 120,
    sustain: true,
    holdFraction: 0.8,
    // Los valores siguientes solo se han probado con audio sintético: pendientes de ajustar con violín real.
    clarityMin: 0.85,
    minDb: -50,
    windowMs: 40, // unos 8 periodos de Sol3
    wrongNoteMs: 250,
    reattackDipDb: 6,
    reattackGapMs: 30,
  },
};
