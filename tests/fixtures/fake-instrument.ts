import type { InstrumentProfile } from '../../src/instruments/types.ts';

/**
 * Instrumento inventado para las pruebas: transpositor, en clave de fa, con otro registro y otros
 * parámetros. Si el motor funciona con él, no depende del violín.
 */
export const fakeBass: InstrumentProfile = {
  id: 'fake-bass',
  nameKey: 'instrument.fake',
  range: { minMidi: 34, maxMidi: 65 },
  clefs: ['bass'],
  transposition: -14,
  polyphonic: false,
  detection: {
    toleranceCents: 25,
    stableMs: 200,
    sustain: false,
    holdFraction: 0.7,
    clarityMin: 0.85,
    minDb: -50,
    windowMs: 90,
    wrongNoteMs: 400,
    reattackDipDb: 6,
    reattackGapMs: 60,
  },
};
