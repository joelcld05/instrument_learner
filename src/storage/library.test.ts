import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { addScore, listScores, removeScore } from './library.ts';

it('guarda, lista y quita partituras sin duplicar las idénticas', async () => {
  expect(await listScores()).toEqual([]);
  const first = await addScore('a.musicxml', '<a/>');
  const second = await addScore('b.mxl', '<b/>');
  expect(await addScore('a.musicxml', '<a/>')).toBe(first);
  // Mismo nombre con otro contenido: se conservan las dos, no se pisa nada.
  const corrected = await addScore('a.musicxml', '<a2/>');
  expect(await listScores()).toEqual([
    { id: first, name: 'a.musicxml', xml: '<a/>' },
    { id: second, name: 'b.mxl', xml: '<b/>' },
    { id: corrected, name: 'a.musicxml', xml: '<a2/>' },
  ]);
  await removeScore(first);
  expect((await listScores()).map((s) => s.id)).toEqual([second, corrected]);
});
