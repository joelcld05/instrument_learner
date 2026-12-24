import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { encodeWav } from '../src/audio/wav.ts';
import { synth } from '../tests/synth.ts';

const dir = mkdtempSync(join(tmpdir(), 'evaluate-'));
afterAll(() => rmSync(dir, { recursive: true }));

/** Escribe un WAV sintético y su JSON, y ejecuta la herramienta como lo haría una persona. */
function evaluate(played: number[], expected: number[]): string {
  const segments = played.flatMap((midi) => [
    { midi, ms: 450 },
    { midi: null, ms: 80 },
  ]);
  const wav = join(dir, 'prueba.wav');
  const json = join(dir, 'prueba.json');
  writeFileSync(wav, Buffer.from(encodeWav(synth(segments, { sampleRate: 44100 }), 44100)));
  const notes = expected.map((soundingMidi) => ({ name: `MIDI ${soundingMidi}`, soundingMidi }));
  writeFileSync(json, JSON.stringify({ instrument: 'violin', a4: 440, expected: notes }));
  return execFileSync(process.execPath, ['tools/evaluate.ts', wav, json], { encoding: 'utf8' });
}

describe('herramienta de evaluación de grabaciones', () => {
  it('informa del 100 % cuando se tocan todas las notas', () => {
    const output = evaluate([62, 64, 66, 67], [62, 64, 66, 67]);
    expect(output).toContain('Acierto: 4 de 4 notas (100.0 %)');
  });

  it('informa de las notas que no se reconocen', () => {
    // Falta la tercera nota: la máquina de estados se queda esperándola.
    const output = evaluate([62, 64, 67], [62, 64, 66, 67]);
    expect(output).toContain('Acierto: 2 de 4 notas (50.0 %)');
    expect(output).toMatch(/3\s+MIDI 66\s+NO reconocida/);
  });
});
