import { describe, expect, it } from 'vitest';
import { synth } from '../../tests/synth.ts';
import { createDetector } from '../audio/detector.ts';
import { freqToMidi } from '../core/pitch.ts';
import { violin } from '../instruments/violin.ts';
import { createStringTuner, type TunerState, tunerProfile } from './string-tuner.ts';

/** Afina con audio sintético, por el mismo camino que la app. */
function tune(midi: number, chosen: number | null = null, a4 = 440): TunerState | null {
  const tuner = createStringTuner(violin.strings);
  let state: TunerState | null = null;
  createDetector(48000, tunerProfile(violin)).push(
    synth([{ midi, ms: 600 }], { a4, noise: 0.005 }),
    (r) => {
      if (r.voiced) state = tuner.push(freqToMidi(r.freq, a4), chosen);
    },
  );
  return state;
}

describe('afinador', () => {
  it('reconoce cada cuerda afinada, también con otro diapasón', () => {
    for (const string of violin.strings ?? []) {
      expect(tune(string)).toMatchObject({ target: string, status: 'inTune' });
      expect(tune(string, null, 432)).toMatchObject({ target: string, status: 'inTune' });
    }
  });

  it('indica si está alta o baja y cuánto', () => {
    const low = tune(68.8);
    expect(low).toMatchObject({ target: 69, status: 'low' });
    expect(low?.cents).toBeCloseTo(-20, -0.5);
    expect(tune(69.1)).toMatchObject({ target: 69, status: 'high' });
  });

  it('oye una cuerda muy floja, por debajo del registro del instrumento', () => {
    const slack = tune(51);
    expect(slack).toMatchObject({ target: 55, status: 'low' });
    expect(slack?.cents).toBeCloseTo(-400, -1);
  });

  it('con la cuerda elegida no salta a la vecina', () => {
    expect(tune(65)?.target).toBe(62);
    expect(tune(65, 69)).toMatchObject({ target: 69, status: 'low' });
  });

  it('una lectura suelta errónea no mueve la aguja', () => {
    const tuner = createStringTuner(violin.strings);
    for (let i = 0; i < 10; i++) tuner.push(69, null);
    expect(tuner.push(81, null)).toMatchObject({ target: 69, cents: 0, status: 'inTune' });
  });

  it('sin cuerdas usa el semitono más cercano', () => {
    expect(createStringTuner(undefined).push(60.2, null).target).toBe(60);
  });
});
