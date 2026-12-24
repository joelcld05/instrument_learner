import { describe, expect, it } from 'vitest';
import { fakeBass } from '../../tests/fixtures/fake-instrument.ts';
import { violin } from '../instruments/violin.ts';
import { createMatcher, type Frame, type MatchEvent } from './matcher.ts';

interface Part {
  /** Altura que suena (MIDI con decimales), función del tiempo, o null para silencio. */
  midi: number | null | ((ms: number) => number);
  ms: number;
  db?: number;
}

/** Lecturas cada 10 ms, como las da el detector. */
function frames(parts: Part[]): Frame[] {
  const out: Frame[] = [];
  let t = 0;
  for (const part of parts) {
    for (let elapsed = 0; elapsed < part.ms; elapsed += 10, t += 10) {
      const midi = typeof part.midi === 'function' ? part.midi(elapsed) : part.midi;
      out.push({ t, midi, db: midi === null ? -80 : (part.db ?? -20) });
    }
  }
  return out;
}

function run(expected: number[], parts: Part[], params = violin.detection) {
  const matcher = createMatcher(expected, params);
  const events: MatchEvent[] = frames(parts).flatMap((f) => matcher.push(f));
  return {
    hits: events.filter((e) => e.type === 'hit').map((e) => e.index),
    misses: events.filter((e) => e.type === 'miss').length,
    finished: events.some((e) => e.type === 'finished'),
    events,
    matcher,
  };
}

describe('acierto', () => {
  it('da por buena una nota afinada y estable, y avanza', () => {
    const r = run([62, 64], [{ midi: 62.1, ms: 300 }]);
    expect(r.hits).toEqual([0]);
    expect(r.matcher.index).toBe(1);
    expect(r.finished).toBe(false);
  });

  it('exige el tiempo de nota estable', () => {
    expect(run([62], [{ midi: 62, ms: 100 }]).hits).toEqual([]);
    expect(run([62], [{ midi: 62, ms: 140 }]).hits).toEqual([0]);
  });

  it('termina al completar la última nota', () => {
    const r = run(
      [62, 64],
      [
        { midi: 62, ms: 200 },
        { midi: 64, ms: 200 },
      ],
    );
    expect(r.hits).toEqual([0, 1]);
    expect(r.finished).toBe(true);
  });

  it('acepta el borde de la tolerancia y rechaza lo que la supera', () => {
    expect(run([62], [{ midi: 62.34, ms: 300 }]).hits).toEqual([0]);
    expect(run([62], [{ midi: 62.4, ms: 300 }]).hits).toEqual([]);
    expect(run([62], [{ midi: 61.6, ms: 300 }]).hits).toEqual([]);
  });

  it('suaviza el vibrato aunque sus picos salgan de la tolerancia', () => {
    const vibrato = (ms: number) => 62 + 0.45 * Math.sin((2 * Math.PI * 6 * ms) / 1000);
    const r = run([62], [{ midi: vibrato, ms: 600 }]);
    expect(r.hits).toEqual([0]);
    expect(r.misses).toBe(0);
  });

  it('informa de la desviación en cents', () => {
    const hit = run([62], [{ midi: 62.2, ms: 300 }]).events.find((e) => e.type === 'hit');
    expect(hit?.type === 'hit' && hit.cents).toBeCloseTo(20, 6);
  });

  it('permite corregir la afinación sin soltar la nota', () => {
    const r = run(
      [62],
      [
        { midi: 61.5, ms: 400 },
        { midi: 62, ms: 300 },
      ],
    );
    expect(r.hits).toEqual([0]);
  });
});

describe('error', () => {
  it('cuenta una vez una nota equivocada sostenida y no avanza', () => {
    const r = run([62], [{ midi: 64, ms: 800 }]);
    expect(r.misses).toBe(1);
    expect(r.hits).toEqual([]);
    expect(r.matcher.index).toBe(0);
  });

  it('una octava de diferencia es un error', () => {
    const r = run([62], [{ midi: 74, ms: 600 }]);
    expect(r.hits).toEqual([]);
    expect(r.misses).toBe(1);
  });

  it('tras el error se puede acertar', () => {
    const r = run(
      [62],
      [
        { midi: 64, ms: 500 },
        { midi: 62, ms: 300 },
      ],
    );
    expect(r.misses).toBe(1);
    expect(r.hits).toEqual([0]);
  });

  it('descarta un salto de octava suelto del detector', () => {
    const r = run(
      [62],
      [
        { midi: 62, ms: 60 },
        { midi: 74, ms: 20 },
        { midi: 62, ms: 100 },
      ],
    );
    expect(r.hits).toEqual([0]);
    expect(r.misses).toBe(0);
  });
});

describe('nota repetida', () => {
  it('una nota sostenida no completa dos notas iguales', () => {
    const r = run([62, 62], [{ midi: 62, ms: 3000 }]);
    expect(r.hits).toEqual([0]);
    expect(r.misses).toBe(0);
  });

  it('un silencio entre ambas cuenta como nuevo ataque', () => {
    const r = run(
      [62, 62],
      [
        { midi: 62, ms: 300 },
        { midi: null, ms: 60 },
        { midi: 62, ms: 300 },
      ],
    );
    expect(r.hits).toEqual([0, 1]);
  });

  it('una caída y subida de volumen cuenta como nuevo ataque', () => {
    const r = run(
      [62, 62],
      [
        { midi: 62, ms: 300, db: -20 },
        { midi: 62, ms: 40, db: -32 },
        { midi: 62, ms: 300, db: -20 },
      ],
    );
    expect(r.hits).toEqual([0, 1]);
  });

  it('una nota que solo se apaga no es un nuevo ataque', () => {
    const fading = [-20, -24, -28, -32, -36, -40].map((db) => ({ midi: 62, ms: 200, db }));
    expect(run([62, 62], fading).hits).toEqual([0]);
  });

  it('un hueco más corto que el mínimo no cuenta', () => {
    const r = run(
      [62, 62],
      [
        { midi: 62, ms: 300 },
        { midi: null, ms: 20 },
        { midi: 62, ms: 300 },
      ],
    );
    expect(r.hits).toEqual([0]);
  });

  it('la misma nota en otra octava no necesita nuevo ataque', () => {
    const r = run(
      [62, 74],
      [
        { midi: 62, ms: 300 },
        { midi: 74, ms: 300 },
      ],
    );
    expect(r.hits).toEqual([0, 1]);
  });
});

describe('silencio y transición', () => {
  it('el silencio no produce nada', () => {
    const r = run([62], [{ midi: null, ms: 5000 }]);
    expect(r.events).toEqual([]);
  });

  it('no penaliza un sonido breve entre dos notas', () => {
    const r = run(
      [62, 66],
      [
        { midi: 62, ms: 300 },
        { midi: 64, ms: 150 },
        { midi: 66, ms: 300 },
      ],
    );
    expect(r.hits).toEqual([0, 1]);
    expect(r.misses).toBe(0);
  });

  it('seguir sosteniendo la nota anterior no es un error de la siguiente', () => {
    const r = run([62, 64], [{ midi: 62, ms: 2000 }]);
    expect(r.hits).toEqual([0]);
    expect(r.misses).toBe(0);
  });

  it('un deslizamiento lento hacia la siguiente nota la completa', () => {
    const slide = (ms: number) => 62 + Math.min(2, ms / 300);
    const r = run(
      [62, 64],
      [
        { midi: 62, ms: 300 },
        { midi: slide, ms: 1000 },
      ],
    );
    expect(r.hits).toEqual([0, 1]);
  });
});

describe('controles', () => {
  it('salta una nota sin darla por buena', () => {
    const matcher = createMatcher([62, 64], violin.detection);
    matcher.skip();
    expect(matcher.index).toBe(1);
    const events = frames([{ midi: 64, ms: 300 }]).flatMap((f) => matcher.push(f));
    expect(events.map((e) => e.type)).toEqual(['hit', 'finished']);
  });

  it('reinicia', () => {
    const matcher = createMatcher([62], violin.detection);
    for (const f of frames([{ midi: 62, ms: 300 }])) matcher.push(f);
    expect(matcher.index).toBe(1);
    matcher.reset();
    expect(matcher.index).toBe(0);
    expect(matcher.pitch).toBeNull();
  });

  it('indica qué nota acertada sigue sonando', () => {
    const matcher = createMatcher([62, 64], violin.detection);
    for (const f of frames([{ midi: 62, ms: 300 }])) matcher.push(f);
    expect(matcher.index).toBe(1);
    expect(matcher.held).toBe(0);
    for (const f of frames([{ midi: 64, ms: 60 }])) matcher.push({ ...f, t: f.t + 300 });
    expect(matcher.held).toBeNull();
  });

  it('expone la altura suavizada de la nota en curso', () => {
    const matcher = createMatcher([62], violin.detection);
    for (const f of frames([{ midi: 64.2, ms: 100 }])) matcher.push(f);
    expect(matcher.pitch).toBeCloseTo(64.2, 6);
  });
});

describe('otro perfil', () => {
  it('usa los parámetros del perfil, no los del violín', () => {
    // 150 ms bastan para el violín (120 ms) pero no para el instrumento ficticio (200 ms).
    expect(run([40], [{ midi: 40, ms: 150 }], violin.detection).hits).toEqual([0]);
    expect(run([40], [{ midi: 40, ms: 150 }], fakeBass.detection).hits).toEqual([]);
    expect(run([40], [{ midi: 40, ms: 250 }], fakeBass.detection).hits).toEqual([0]);
    // 30 cents entran en la tolerancia del violín (35) y no en la del ficticio (25).
    expect(run([40], [{ midi: 40.3, ms: 400 }], fakeBass.detection).hits).toEqual([]);
  });
});
