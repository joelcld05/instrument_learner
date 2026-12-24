// Evalúa una grabación de prueba hecha con la app: `node tools/evaluate.ts prueba.wav prueba.json`
// Pasa el audio por el mismo detector y la misma máquina de estados que la app e informa del
// porcentaje de notas esperadas que se reconocen.
import { readFileSync } from 'node:fs';
import { decodeWav } from '../src/audio/wav.ts';
import { evaluateSamples } from '../src/evaluate.ts';
import { getInstrument } from '../src/instruments/index.ts';
import { holdMs } from '../src/matcher/matcher.ts';

interface TestFile {
  instrument: string;
  a4?: number;
  /** Negras por minuto con las que se calcula cuánto hay que sostener cada nota. */
  tempo?: number;
  detection?: Record<string, number | boolean>;
  expected: { name: string; soundingMidi: number; quarters?: number; recognizedLive?: boolean }[];
}

const [wavPath, jsonPath] = process.argv.slice(2);
if (!wavPath || !jsonPath) {
  console.error('Uso: node tools/evaluate.ts <grabación.wav> <notas.json>');
  process.exit(2);
}

const test = JSON.parse(readFileSync(jsonPath, 'utf8')) as TestFile;
const base = getInstrument(test.instrument);
// Se usan los ajustes con los que se grabó (tolerancia, nota estable…), si el JSON los trae.
const profile = { ...base, detection: { ...base.detection, ...test.detection } };
const file = readFileSync(wavPath);
const { samples, sampleRate } = decodeWav(
  file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer,
);
const result = evaluateSamples(
  samples,
  sampleRate,
  test.expected.map((note) => note.soundingMidi),
  profile,
  test.a4,
  (i) => (test.tempo ? holdMs(test.expected[i].quarters ?? 0, test.tempo, profile.detection) : 0),
);

const seconds = (samples.length / sampleRate).toFixed(1);
console.log(`${wavPath}: ${seconds} s a ${sampleRate} Hz, ${test.expected.length} notas esperadas`);
test.expected.forEach((note, i) => {
  const at = result.hitAt[i];
  const offline = at === null ? 'NO reconocida' : `reconocida a los ${(at / 1000).toFixed(2)} s`;
  const live =
    note.recognizedLive === undefined ? '' : `  (en directo: ${note.recognizedLive ? 'sí' : 'no'})`;
  console.log(`${String(i + 1).padStart(4)}  ${note.name.padEnd(6)} ${offline}${live}`);
});
const hits = result.hitAt.filter((at) => at !== null).length;
console.log(`Errores señalados: ${result.misses}`);
console.log(`Acierto: ${hits} de ${test.expected.length} notas (${result.percent.toFixed(1)} %)`);
