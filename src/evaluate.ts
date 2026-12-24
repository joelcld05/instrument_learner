import { createDetector } from './audio/detector.ts';
import { A4_DEFAULT, freqToMidi } from './core/pitch.ts';
import type { InstrumentProfile } from './instruments/types.ts';
import { createMatcher } from './matcher/matcher.ts';

export interface Evaluation {
  /** Por cada nota esperada, el instante (ms) en que se reconoció, o null. */
  hitAt: (number | null)[];
  misses: number;
  /** Porcentaje de notas esperadas reconocidas. */
  percent: number;
}

/** Pasa un audio completo por el mismo detector y la misma máquina de estados que usa la app. */
export function evaluateSamples(
  samples: Float32Array,
  sampleRate: number,
  expectedSoundingMidi: readonly number[],
  profile: InstrumentProfile,
  a4 = A4_DEFAULT,
  /** Tiempo que hay que sostener cada nota, si el perfil lo exige. Ver `createMatcher`. */
  noteHoldMs?: (index: number) => number,
): Evaluation {
  const detector = createDetector(sampleRate, profile);
  const matcher = createMatcher(expectedSoundingMidi, profile.detection, noteHoldMs);
  const hitAt: (number | null)[] = expectedSoundingMidi.map(() => null);
  let misses = 0;
  detector.push(samples, (r) => {
    const midi = r.voiced ? freqToMidi(r.freq, a4) : null;
    for (const event of matcher.push({ t: r.t, midi, db: r.db })) {
      if (event.type === 'hit') hitAt[event.index] = event.t;
      if (event.type === 'miss') misses++;
    }
  });
  const hits = hitAt.filter((t) => t !== null).length;
  return { hitAt, misses, percent: hitAt.length ? (100 * hits) / hitAt.length : 0 };
}
