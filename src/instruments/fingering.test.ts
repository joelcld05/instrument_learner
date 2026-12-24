import { describe, expect, it } from 'vitest';
import { fakeBass } from '../../tests/fixtures/fake-instrument.ts';
import { suggestFingering } from './fingering.ts';
import { violin } from './violin.ts';

const where = (midi: number) => {
  const f = suggestFingering(midi, violin);
  return f && [f.string, f.finger];
};

describe('digitación sugerida en el violín', () => {
  it('las cuerdas al aire se tocan al aire', () => {
    expect([55, 62, 69, 76].map(where)).toEqual([
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
    ]);
  });

  it('escala de Re mayor: cuerdas Re y La, dedos 0 a 3', () => {
    expect([62, 64, 66, 67, 69, 71, 73, 74].map(where)).toEqual([
      [1, 0],
      [1, 1],
      [1, 2],
      [1, 3],
      [2, 0],
      [2, 1],
      [2, 2],
      [2, 3],
    ]);
  });

  it('distingue la posición del dedo por semitonos', () => {
    expect(suggestFingering(65, violin)).toEqual({ string: 1, semitones: 3, finger: 2 }); // Fa natural
    expect(suggestFingering(66, violin)).toEqual({ string: 1, semitones: 4, finger: 2 }); // Fa sostenido
  });

  it('prefiere la cuerda al aire al cuarto dedo', () => {
    expect(where(69)).toEqual([2, 0]);
    expect(where(83)).toEqual([3, 4]); // Si5: cuarto dedo en la cuerda Mi
  });

  it('más allá de la primera posición no propone dedo', () => {
    expect(suggestFingering(88, violin)).toEqual({ string: 3, semitones: 12, finger: null });
  });

  it('no propone nada por debajo de la cuerda más grave', () => {
    expect(suggestFingering(54, violin)).toBeNull();
  });
});

describe('otros instrumentos', () => {
  it('sin cuerdas descritas en el perfil no hay digitación', () => {
    expect(suggestFingering(48, fakeBass)).toBeNull();
  });

  it('usa las cuerdas y los dedos del perfil, no los del violín', () => {
    const cello = {
      ...fakeBass,
      strings: [36, 43, 50, 57],
      fingerboard: { fingers: [0, 1, 1, 2, 3, 4], guides: [2, 3, 4, 5] },
    };
    expect(suggestFingering(47, cello)).toEqual({ string: 1, semitones: 4, finger: 3 });
    expect(suggestFingering(50, cello)).toEqual({ string: 2, semitones: 0, finger: 0 });
  });
});
