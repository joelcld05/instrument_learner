// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fakeBass } from '../../tests/fixtures/fake-instrument.ts';
import { attributes, BASS, measure, note, score } from '../../tests/fixtures/musicxml.ts';
import { type SynthSegment, synth } from '../../tests/synth.ts';
import { noteName } from '../core/pitch.ts';
import { evaluateSamples } from '../evaluate.ts';
import { instruments } from '../instruments/index.ts';
import { violin } from '../instruments/violin.ts';
import { holdMs } from '../matcher/matcher.ts';
import { type ExpectedNote, parseMusicXml } from '../score/musicxml.ts';
import { lessonsFor, loadLesson } from './index.ts';

/** Toca las notas con audio sintético: notas separadas por un silencio corto, como arcos sueltos. */
function perform(notes: ExpectedNote[], options: Parameters<typeof synth>[1] = {}): Float32Array {
  const segments: SynthSegment[] = [{ midi: null, ms: 200 }];
  for (const n of notes) segments.push({ midi: n.soundingMidi, ms: 450 }, { midi: null, ms: 80 });
  return synth(segments, { noise: 0.01, vibratoCents: 15, ...options });
}

describe('lecciones de violín', () => {
  const lessons = lessonsFor('violin');

  it('hay dos lecciones, con título y nivel', () => {
    expect(lessons.map((l) => [l.id, l.level])).toEqual([
      ['cuerdas-al-aire', 1],
      ['escala-re-mayor', 2],
    ]);
    for (const lesson of lessons) expect(lesson.title.es).toBeTruthy();
  });

  it('cuerdas al aire: Sol, Re, La y Mi, sin avisos', async () => {
    const part = parseMusicXml(await loadLesson('violin', lessons[0]), violin).parts[0];
    expect(part.warnings).toEqual([]);
    expect(part.notes.map((n) => n.soundingMidi)).toEqual([
      ...(violin.strings ?? []),
      ...(violin.strings ?? []).flatMap((s) => [s, s]),
    ]);
  });

  it('escala de Re mayor: sube y baja una octava con Fa♯ y Do♯', async () => {
    const part = parseMusicXml(await loadLesson('violin', lessons[1]), violin).parts[0];
    expect(part.warnings).toEqual([]);
    expect(part.notes.map((n) => noteName(n, 'solfege')).join(' ')).toBe(
      'Re4 Mi4 Fa♯4 Sol4 La4 Si4 Do♯5 Re5 Do♯5 Si4 La4 Sol4 Fa♯4 Mi4 Re4',
    );
  });

  for (const sampleRate of [44100, 48000]) {
    it(`cada lección se completa con audio sintético a ${sampleRate} Hz`, async () => {
      for (const lesson of lessons) {
        const { notes } = parseMusicXml(await loadLesson('violin', lesson), violin).parts[0];
        const audio = perform(notes, { sampleRate });
        const result = evaluateSamples(
          audio,
          sampleRate,
          notes.map((n) => n.soundingMidi),
          violin,
        );
        expect(result.percent, lesson.id).toBe(100);
        expect(result.misses, lesson.id).toBe(0);
      }
    });
  }

  it('con el modo sostenido hay que mantener cada nota su duración escrita', async () => {
    const tempo = 120;
    for (const lesson of lessons) {
      const { notes } = parseMusicXml(await loadLesson('violin', lesson), violin).parts[0];
      const expected = notes.map((n) => n.soundingMidi);
      const hold = (i: number) => holdMs(notes[i].quarters, tempo, violin.detection);
      /** Cada nota suena `fraction` de su duración escrita; el resto es silencio. */
      const play = (fraction: number) =>
        synth(
          notes.flatMap((n) => {
            const ms = (n.quarters * 60_000) / tempo;
            return [
              { midi: n.soundingMidi, ms: ms * fraction },
              { midi: null, ms: ms * (1 - fraction) + 60 },
            ];
          }),
          { noise: 0.01, vibratoCents: 10 },
        );
      const full = evaluateSamples(play(1), 48000, expected, violin, 440, hold);
      expect(full.percent, lesson.id).toBe(100);
      expect(full.misses, lesson.id).toBe(0);
      // Notas cortadas a la mitad: la lección no avanza. (Como mucho cuenta la primera nota, si
      // más adelante suena la misma altura con una figura más larga.)
      const half = evaluateSamples(play(0.5), 48000, expected, violin, 440, hold);
      expect(half.hitAt[1], lesson.id).toBeNull();
    }
  });

  it('con el modo sostenido un vibrato amplio no da la nota por buena', async () => {
    const audio = synth([{ midi: 69, ms: 3000 }], { noise: 0.01, vibratoCents: 60 });
    expect(evaluateSamples(audio, 48000, [69], violin, 440, () => 1000).percent).toBe(0);
    const steady = synth([{ midi: 69, ms: 3000 }], { noise: 0.01 });
    expect(evaluateSamples(steady, 48000, [69], violin, 440, () => 1000).percent).toBe(100);
  });

  it('se completa con el La4 a 442 Hz si la app usa ese diapasón', async () => {
    const { notes } = parseMusicXml(await loadLesson('violin', lessons[1]), violin).parts[0];
    const expected = notes.map((n) => n.soundingMidi);
    const audio = perform(notes, { a4: 448 });
    expect(evaluateSamples(audio, 48000, expected, violin, 448).percent).toBe(100);
    // Con el diapasón equivocado (unos 31 cents de diferencia más el vibrato) no debe pasar todo.
    expect(evaluateSamples(perform(notes, { a4: 452 }), 48000, expected, violin, 440).percent).toBe(
      0,
    );
  });

  it('una escala tocada ligada (sin silencios entre notas) también se completa', async () => {
    const { notes } = parseMusicXml(await loadLesson('violin', lessons[1]), violin).parts[0];
    const legato = synth(
      notes.map((n) => ({ midi: n.soundingMidi, ms: 400 })),
      { noise: 0.01 },
    );
    const expected = notes.map((n) => n.soundingMidi);
    expect(evaluateSamples(legato, 48000, expected, violin).percent).toBe(100);
  });

  it('una nota sostenida no completa dos cuerdas al aire iguales', async () => {
    const audio = synth([{ midi: 55, ms: 3000 }], { noise: 0.01 });
    expect(evaluateSamples(audio, 48000, [55, 55], violin).hitAt[1]).toBeNull();
  });

  it('las notas equivocadas no completan la lección', async () => {
    const { notes } = parseMusicXml(await loadLesson('violin', lessons[1]), violin).parts[0];
    const wrong = perform(notes.map((n) => ({ ...n, soundingMidi: n.soundingMidi + 1 })));
    const result = evaluateSamples(
      wrong,
      48000,
      notes.map((n) => n.soundingMidi),
      violin,
    );
    expect(result.percent).toBe(0);
    expect(result.misses).toBeGreaterThan(0);
  });
});

describe('el motor no depende del violín', () => {
  it('completa una partitura con un instrumento transpositor en clave de fa', () => {
    const xml = score({
      P1: [
        measure(note('C', 4) + note('D', 4) + note('E', 4) + note('F', 4), attributes(BASS)),
        measure(note('F', 4) + note('G', 4, { duration: 2 })),
      ],
    });
    const { notes, warnings } = parseMusicXml(xml, fakeBass).parts[0];
    expect(warnings).toEqual([]);
    const expected = notes.map((n) => n.soundingMidi);
    expect(expected).toEqual([46, 48, 50, 51, 51, 53]);
    const audio = perform(notes);
    expect(evaluateSamples(audio, 48000, expected, fakeBass).percent).toBe(100);
    // Tocar las notas escritas (sin transponer) no vale: se compara lo que suena.
    const written = perform(notes.map((n) => ({ ...n, soundingMidi: n.writtenMidi })));
    expect(evaluateSamples(written, 48000, expected, fakeBass).percent).toBe(0);
  });

  it('todas las lecciones de todos los instrumentos se leen y caben en su registro', async () => {
    for (const profile of instruments) {
      const lessons = lessonsFor(profile.id);
      expect(lessons.length, profile.id).toBeGreaterThan(0);
      for (const lesson of lessons) {
        const parsed = parseMusicXml(await loadLesson(profile.id, lesson), profile);
        expect(parsed.parts[0].warnings, `${profile.id}/${lesson.id}`).toEqual([]);
      }
    }
  });
});
