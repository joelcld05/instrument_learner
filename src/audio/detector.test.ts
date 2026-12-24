import { describe, expect, it } from 'vitest';
import { fakeBass } from '../../tests/fixtures/fake-instrument.ts';
import { synth } from '../../tests/synth.ts';
import { centsBetween, midiToFreq } from '../core/pitch.ts';
import type { InstrumentProfile } from '../instruments/types.ts';
import { violin } from '../instruments/violin.ts';
import { createDetector, type Reading } from './detector.ts';

function detect(samples: Float32Array, sampleRate: number, profile: InstrumentProfile): Reading[] {
  const readings: Reading[] = [];
  const detector = createDetector(sampleRate, profile);
  // Bloques de 128 muestras, como los entrega un AudioWorklet.
  for (let i = 0; i < samples.length; i += 128) {
    detector.push(samples.subarray(i, i + 128), (r) => readings.push(r));
  }
  return readings;
}

const median = (values: number[]) => values.toSorted((a, b) => a - b)[values.length >> 1];

/** Error en cents de las lecturas con nota, pasado el ataque. */
function errors(midi: number, sampleRate: number, profile: InstrumentProfile, vibratoCents = 0) {
  const samples = synth([{ midi, ms: 500 }], { sampleRate, noise: 0.01, vibratoCents });
  const settled = detect(samples, sampleRate, profile).filter((r) => r.t > 150);
  const voiced = settled.filter((r) => r.voiced);
  return {
    voicedRatio: voiced.length / settled.length,
    cents: voiced.map((r) => centsBetween(r.freq, midiToFreq(midi))),
  };
}

describe('detector con tonos sintéticos (armónicos y ruido)', () => {
  for (const sampleRate of [44100, 48000]) {
    it(`reconoce todo el registro del violín a ${sampleRate} Hz`, () => {
      for (let midi = violin.range.minMidi; midi <= violin.range.maxMidi; midi++) {
        const { voicedRatio, cents } = errors(midi, sampleRate, violin);
        expect(voicedRatio, `lecturas con nota en MIDI ${midi}`).toBeGreaterThan(0.95);
        // El sesgo crece en lo más agudo (pocos puntos por periodo): hasta unos 6 cents en La7.
        expect(Math.abs(median(cents)), `afinación en MIDI ${midi}`).toBeLessThan(10);
        // Ninguna lectura se va de octava ni de nota.
        expect(Math.max(...cents.map(Math.abs)), `peor lectura en MIDI ${midi}`).toBeLessThan(50);
      }
    });
  }

  it('sigue el vibrato sin cambiar de nota', () => {
    for (let midi = violin.range.minMidi; midi <= violin.range.maxMidi; midi += 3) {
      const { voicedRatio, cents } = errors(midi, 48000, violin, 25);
      expect(voicedRatio, `lecturas con nota en MIDI ${midi}`).toBeGreaterThan(0.95);
      expect(Math.max(...cents.map(Math.abs)), `peor lectura en MIDI ${midi}`).toBeLessThan(50);
    }
  });

  it('no inventa notas en silencio ni con solo ruido', () => {
    const silence = detect(new Float32Array(24000), 48000, violin);
    expect(silence.length).toBeGreaterThan(10);
    expect(silence.some((r) => r.voiced)).toBe(false);
    const noise = detect(synth([{ midi: null, ms: 500 }], { noise: 0.2 }), 48000, violin);
    expect(noise.filter((r) => r.voiced).length / noise.length).toBeLessThan(0.02);
  });

  it('descarta alturas fuera del registro del perfil', () => {
    const below = detect(synth([{ midi: 45, ms: 400 }]), 48000, violin);
    expect(below.some((r) => r.voiced)).toBe(false);
  });

  it('funciona con otro perfil: otro registro y otra ventana', () => {
    for (let midi = fakeBass.range.minMidi; midi <= fakeBass.range.maxMidi; midi++) {
      const { voicedRatio, cents } = errors(midi, 48000, fakeBass);
      expect(voicedRatio, `lecturas con nota en MIDI ${midi}`).toBeGreaterThan(0.95);
      expect(Math.abs(median(cents)), `afinación en MIDI ${midi}`).toBeLessThan(5);
    }
    // Una nota del violín queda fuera del registro de este instrumento.
    expect(detect(synth([{ midi: 88, ms: 400 }]), 48000, fakeBass).some((r) => r.voiced)).toBe(
      false,
    );
  });
});
