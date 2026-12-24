import { describe, expect, it } from 'vitest';
import { synth } from '../../tests/synth.ts';
import { decodeWav, encodeWav } from './wav.ts';

describe('WAV', () => {
  it('codifica y decodifica sin perder más que la cuantización', () => {
    const samples = synth([{ midi: 69, ms: 50 }], { sampleRate: 44100 });
    const decoded = decodeWav(encodeWav(samples, 44100));
    expect(decoded.sampleRate).toBe(44100);
    expect(decoded.samples.length).toBe(samples.length);
    for (let i = 0; i < samples.length; i++) {
      expect(Math.abs(decoded.samples[i] - samples[i])).toBeLessThan(1 / 16000);
    }
  });

  it('rechaza lo que no es un WAV', () => {
    expect(() => decodeWav(new TextEncoder().encode('esto no es audio').buffer)).toThrow();
    expect(() => decodeWav(new ArrayBuffer(4))).toThrow();
  });
});
