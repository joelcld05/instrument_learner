// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { loadSettings, saveSetting } from './settings.ts';

beforeEach(() => localStorage.clear());

describe('ajustes guardados', () => {
  it('guarda solo lo que se cambia, por instrumento', () => {
    saveSetting('violin', 'a4', 442);
    saveSetting('violin', 'sustain', false);
    expect(loadSettings('violin')).toEqual({ a4: 442, sustain: false });
    expect(loadSettings('viola')).toEqual({});
  });

  it('descarta valores desconocidos, fuera de límites o de otro tipo', () => {
    localStorage.setItem(
      'settings:violin',
      JSON.stringify({ a4: 9999, tempo: '60', naming: 'x', sustain: 1, otro: 3, stableMs: 200 }),
    );
    expect(loadSettings('violin')).toEqual({ stableMs: 200 });
  });

  it('no falla si lo guardado está dañado', () => {
    for (const broken of ['{no es json', 'null', '3', '"texto"', '[]']) {
      localStorage.setItem('settings:violin', broken);
      expect(loadSettings('violin')).toEqual({});
    }
    saveSetting('violin', 'tempo', 80);
    expect(loadSettings('violin')).toEqual({ tempo: 80 });
  });
});
