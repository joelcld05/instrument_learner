import { describe, expect, it } from 'vitest';
import {
  centsBetween,
  freqToMidi,
  midiToFreq,
  midiToSpelling,
  noteName,
  spellingToMidi,
  tuning,
} from './pitch.ts';

describe('frecuencia, nota y cents', () => {
  it('convierte los extremos del violín', () => {
    expect(midiToFreq(69)).toBe(440);
    expect(midiToFreq(55)).toBeCloseTo(196, 0);
    expect(midiToFreq(105)).toBeCloseTo(3520, 6);
    expect(freqToMidi(196)).toBeCloseTo(55, 2);
  });

  it('respeta el La4 ajustable', () => {
    expect(midiToFreq(69, 442)).toBe(442);
    expect(freqToMidi(442, 442)).toBeCloseTo(69, 10);
    expect(freqToMidi(440, 442)).toBeLessThan(69);
  });

  it('es reversible en todo el registro', () => {
    for (let midi = 21; midi <= 108; midi++) {
      expect(freqToMidi(midiToFreq(midi, 435), 435)).toBeCloseTo(midi, 9);
    }
  });

  it('calcula la desviación en cents', () => {
    expect(centsBetween(440, 440)).toBe(0);
    expect(centsBetween(880, 440)).toBeCloseTo(1200, 9);
    expect(centsBetween(midiToFreq(69.35), 440)).toBeCloseTo(35, 6);
    expect(centsBetween(430, 440)).toBeLessThan(0);
  });
});

describe('nombres de nota', () => {
  it('pasa de nota escrita a MIDI', () => {
    expect(spellingToMidi({ step: 'G', alter: 0, octave: 3 })).toBe(55);
    expect(spellingToMidi({ step: 'C', alter: 0, octave: 4 })).toBe(60);
    expect(spellingToMidi({ step: 'F', alter: 1, octave: 4 })).toBe(66);
    expect(spellingToMidi({ step: 'G', alter: -1, octave: 4 })).toBe(66);
    expect(spellingToMidi({ step: 'C', alter: -1, octave: 4 })).toBe(59);
  });

  it('nombra en Do-Re-Mi, en C-D-E u oculta', () => {
    const faSostenido = { step: 'F', alter: 1, octave: 4 } as const;
    expect(noteName(faSostenido, 'solfege')).toBe('Fa♯4');
    expect(noteName(faSostenido, 'letters')).toBe('F♯4');
    expect(noteName(faSostenido, 'hidden')).toBe('');
    expect(noteName({ step: 'B', alter: -1, octave: 3 }, 'solfege')).toBe('Si♭3');
    expect(noteName(midiToSpelling(55), 'solfege')).toBe('Sol3');
    expect(noteName(midiToSpelling(105), 'solfege')).toBe('La7');
  });
});

describe('afinación', () => {
  it('distingue afinada, alta y baja en la misma nota', () => {
    expect(tuning(62.1, 62, 35)).toMatchObject({ status: 'inTune', nearest: 62 });
    expect(tuning(62.4, 62, 35).status).toBe('high');
    expect(tuning(61.6, 62, 35).status).toBe('low');
    expect(tuning(62.4, 62, 35).cents).toBeCloseTo(40, 6);
  });

  it('avisa cuando es otra nota', () => {
    expect(tuning(64.1, 62, 35)).toMatchObject({ status: 'otherHigh', nearest: 64 });
    expect(tuning(59.9, 62, 35).status).toBe('otherLow');
  });

  it('sin nota esperada mide contra la más cercana', () => {
    expect(tuning(69.2, null, 35)).toMatchObject({ status: 'inTune', nearest: 69 });
  });
});
