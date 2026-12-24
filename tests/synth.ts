// Audio sintético para las pruebas. No sustituye a las grabaciones de un instrumento real.
import { midiToFreq } from '../src/core/pitch.ts';

export interface SynthSegment {
  /** Nota MIDI que suena, o null para silencio. */
  midi: number | null;
  ms: number;
  /** Amplitud relativa (1 por defecto). */
  amp?: number;
}

export interface SynthOptions {
  sampleRate?: number;
  a4?: number;
  /** Número de armónicos, con amplitud 1/k. */
  harmonics?: number;
  /** Amplitud del ruido blanco (la señal tiene amplitud 0,3). */
  noise?: number;
  vibratoCents?: number;
  vibratoHz?: number;
}

/** Ruido reproducible: las pruebas no deben depender del azar. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tonos con armónicos, ruido y vibrato. La fase es continua entre segmentos (legato). */
export function synth(segments: SynthSegment[], options: SynthOptions = {}): Float32Array {
  const {
    sampleRate = 48000,
    a4 = 440,
    harmonics = 8,
    noise = 0.003,
    vibratoCents = 0,
    vibratoHz = 6,
  } = options;
  const total = segments.reduce((n, s) => n + Math.round((s.ms * sampleRate) / 1000), 0);
  const out = new Float32Array(total);
  const random = mulberry32(42);
  const smoothing = 1 - Math.exp(-1 / (0.004 * sampleRate)); // envolvente de ~4 ms
  let phase = 0;
  let amp = 0;
  let freq = 440;
  let i = 0;
  for (const segment of segments) {
    const n = Math.round((segment.ms * sampleRate) / 1000);
    const target = segment.midi === null ? 0 : 0.3 * (segment.amp ?? 1);
    if (segment.midi !== null) freq = midiToFreq(segment.midi, a4);
    const partials = Math.max(1, Math.min(harmonics, Math.floor((0.45 * sampleRate) / freq)));
    for (let j = 0; j < n; j++, i++) {
      const vibrato = vibratoCents * Math.sin((2 * Math.PI * vibratoHz * i) / sampleRate);
      phase += (2 * Math.PI * freq * 2 ** (vibrato / 1200)) / sampleRate;
      amp += (target - amp) * smoothing;
      let sample = 0;
      for (let k = 1; k <= partials; k++) sample += Math.sin(k * phase) / k;
      out[i] = amp * sample * 0.6 + noise * (2 * random() - 1);
    }
  }
  return out;
}
