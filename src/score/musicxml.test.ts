// @vitest-environment jsdom
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { fakeBass } from '../../tests/fixtures/fake-instrument.ts';
import {
  attributes,
  BASS,
  measure,
  note,
  rest,
  score,
  TREBLE,
} from '../../tests/fixtures/musicxml.ts';
import { MAX_FILE_BYTES } from '../config.ts';
import { noteName } from '../core/pitch.ts';
import { violin } from '../instruments/violin.ts';
import { decodeScoreFile } from './load-file.ts';
import { extractPart, parseMusicXml, type ScoreError } from './musicxml.ts';

const first = attributes(TREBLE);
const names = (xml: string, profile = violin, part = 0) =>
  parseMusicXml(xml, profile).parts[part].notes.map((n) => noteName(n, 'solfege'));
const warnings = (xml: string, profile = violin) =>
  parseMusicXml(xml, profile).parts[0].warnings.map((w) => w.key);
const errorKey = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return (error as ScoreError).key;
  }
  return null;
};

describe('alturas', () => {
  it('respeta alteraciones y octava', () => {
    const xml = score({
      P1: [
        measure(
          note('F', 4, { alter: 1 }) + note('B', 4, { alter: -1 }) + note('C', 5) + note('G', 3),
          first,
        ),
      ],
    });
    const notes = parseMusicXml(xml, violin).parts[0].notes;
    expect(notes.map((n) => n.writtenMidi)).toEqual([66, 70, 72, 55]);
    expect(notes.map((n) => n.soundingMidi)).toEqual([66, 70, 72, 55]);
    expect(names(xml)).toEqual(['Fa♯4', 'Si♭4', 'Do5', 'Sol3']);
  });

  it('acepta enarmónicos por altura y conserva el nombre escrito', () => {
    const xml = score({
      P1: [measure(note('G', 4, { alter: -1 }) + note('F', 4, { alter: 1 }), first)],
    });
    const notes = parseMusicXml(xml, violin).parts[0].notes;
    expect(notes[0].soundingMidi).toBe(notes[1].soundingMidi);
    expect(names(xml)).toEqual(['Sol♭4', 'Fa♯4']);
  });

  it('omite los silencios', () => {
    const xml = score({ P1: [measure(note('D', 4) + rest() + note('E', 4) + rest(), first)] });
    expect(names(xml)).toEqual(['Re4', 'Mi4']);
  });
});

describe('notas ligadas', () => {
  const tieStart = '<tie type="start"/>';
  const tieStop = '<tie type="stop"/>';

  it('une las notas ligadas de igual altura, también entre compases', () => {
    const xml = score({
      P1: [
        measure(
          note('D', 4, { duration: 2 }) + note('A', 4, { duration: 2, inner: tieStart }),
          first,
        ),
        measure(note('A', 4, { duration: 2, inner: tieStop + tieStart })),
        measure(note('A', 4, { duration: 2, inner: tieStop }) + note('A', 4, { duration: 2 })),
      ],
    });
    const notes = parseMusicXml(xml, violin).parts[0].notes;
    expect(notes.map((n) => noteName(n, 'solfege'))).toEqual(['Re4', 'La4', 'La4']);
    expect(notes[1].refs.map((r) => r.measure)).toEqual([0, 1, 2]);
    // La duración de las notas ligadas se suma: es lo que hay que sostener.
    expect(notes.map((n) => n.quarters)).toEqual([2, 6, 2]);
    expect(notes[2].refs).toHaveLength(1);
  });

  it('no confunde una ligadura de expresión (slur) con una de prolongación', () => {
    const slurStart = '<notations><slur type="start"/></notations>';
    const slurStop = '<notations><slur type="stop"/></notations>';
    const xml = score({
      P1: [measure(note('A', 4, { inner: slurStart }) + note('A', 4, { inner: slurStop }), first)],
    });
    expect(names(xml)).toEqual(['La4', 'La4']);
  });
});

describe('repeticiones', () => {
  const forward = '<barline location="left"><repeat direction="forward"/></barline>';
  const backward = (times?: number) =>
    `<barline location="right"><repeat direction="backward"${times ? ` times="${times}"` : ''}/></barline>`;
  const ending = (number: string, type: string, location: string) =>
    `<barline location="${location}"><ending number="${number}" type="${type}"/></barline>`;

  it('desarrolla una repetición desde el principio', () => {
    const xml = score({
      P1: [measure(note('D', 4), first), measure(note('E', 4) + backward()), measure(note('F', 4))],
    });
    expect(names(xml)).toEqual(['Re4', 'Mi4', 'Re4', 'Mi4', 'Fa4']);
  });

  it('vuelve a la barra de inicio de repetición', () => {
    const xml = score({
      P1: [
        measure(note('C', 4), first),
        measure(forward + note('D', 4)),
        measure(note('E', 4) + backward()),
        measure(note('F', 4)),
      ],
    });
    expect(names(xml)).toEqual(['Do4', 'Re4', 'Mi4', 'Re4', 'Mi4', 'Fa4']);
  });

  it('respeta el número de veces', () => {
    const xml = score({ P1: [measure(note('D', 4) + backward(3), first), measure(note('E', 4))] });
    expect(names(xml)).toEqual(['Re4', 'Re4', 'Re4', 'Mi4']);
  });

  it('desarrolla las casillas de primera y segunda vez', () => {
    const xml = score({
      P1: [
        measure(note('C', 4), first),
        measure(ending('1', 'start', 'left') + note('D', 4)),
        measure(
          note('E', 4) +
            `<barline location="right"><ending number="1" type="stop"/><repeat direction="backward"/></barline>`,
        ),
        measure(ending('2', 'start', 'left') + note('F', 4) + ending('2', 'discontinue', 'right')),
        measure(note('G', 4)),
      ],
    });
    expect(names(xml)).toEqual(['Do4', 'Re4', 'Mi4', 'Do4', 'Fa4', 'Sol4']);
  });

  it('dos secciones repetidas seguidas', () => {
    const xml = score({
      P1: [
        measure(note('C', 4) + backward(), first),
        measure(forward + note('D', 4) + backward()),
        measure(note('E', 4)),
      ],
    });
    expect(names(xml)).toEqual(['Do4', 'Do4', 'Re4', 'Re4', 'Mi4']);
  });

  it('las notas repetidas apuntan al mismo compás dibujado', () => {
    const xml = score({ P1: [measure(note('D', 4) + backward(), first)] });
    const notes = parseMusicXml(xml, violin).parts[0].notes;
    expect(notes.map((n) => n.refs[0].measure)).toEqual([0, 0]);
  });

  it('avisa de que no desarrolla D.C. ni Coda', () => {
    const xml = score({
      P1: [measure(`${note('D', 4)}<direction><sound dacapo="yes"/></direction>`, first)],
    });
    expect(warnings(xml)).toContain('warning.jumps');
  });
});

describe('duración', () => {
  it('da la duración escrita en negras, con cualquier valor de divisiones', () => {
    const fine = attributes(TREBLE).replace('<divisions>1<', '<divisions>4<');
    const xml = score({
      P1: [
        measure(
          note('D', 4, { duration: 16 }) +
            note('E', 4, { duration: 2 }) +
            note('F', 4, { duration: 6 }),
          fine,
        ),
      ],
    });
    expect(parseMusicXml(xml, violin).parts[0].notes.map((n) => n.quarters)).toEqual([4, 0.5, 1.5]);
  });
});

describe('acordes, voces y adornos', () => {
  it('pide solo la nota más aguda de un acorde y avisa', () => {
    const xml = score({
      P1: [
        measure(
          note('G', 3) +
            note('D', 4, { chord: true }) +
            note('B', 4, { chord: true }) +
            note('A', 4),
          first,
        ),
      ],
    });
    const part = parseMusicXml(xml, violin).parts[0];
    expect(part.notes.map((n) => noteName(n, 'solfege'))).toEqual(['Si4', 'La4']);
    expect(part.warnings).toContainEqual({ key: 'warning.chords', count: 1 });
  });

  it('con dos voces a la vez pide la más aguda en cada momento', () => {
    const xml = score({
      P1: [
        measure(
          `${note('E', 5, { duration: 2 })}${note('D', 5, { duration: 2 })}<backup><duration>4</duration></backup>${note('C', 4, { duration: 4 })}`,
          first,
        ),
      ],
    });
    expect(names(xml)).toEqual(['Mi5', 'Re5']);
  });

  it('omite las notas de adorno y avisa', () => {
    const xml = score({
      P1: [measure(note('C', 5, { grace: true }) + note('D', 4) + note('E', 4), first)],
    });
    const part = parseMusicXml(xml, violin).parts[0];
    expect(part.notes).toHaveLength(2);
    expect(part.warnings).toContainEqual({ key: 'warning.grace', count: 1 });
  });

  it('coloca cada nota en su posición dentro del compás', () => {
    const xml = score({
      P1: [measure(note('D', 4) + rest() + note('E', 4, { duration: 2 }), attributes(TREBLE))],
    });
    const refs = parseMusicXml(xml, violin).parts[0].notes.map((n) => n.refs[0].onsetTicks);
    expect(refs).toEqual([0, 1920]);
  });
});

describe('varias partes', () => {
  const xml = score(
    {
      P1: [measure(note('D', 4) + note('E', 4), first)],
      P2: [measure(note('G', 3), first)],
    },
    { P1: 'Violín I', P2: 'Violín II' },
  );

  it('ofrece todas las partes con su nombre', () => {
    const parsed = parseMusicXml(xml, violin);
    expect(parsed.title).toBe('Prueba');
    expect(parsed.parts.map((p) => [p.id, p.name, p.notes.length])).toEqual([
      ['P1', 'Violín I', 2],
      ['P2', 'Violín II', 1],
    ]);
  });

  it('extrae una sola parte para dibujarla', () => {
    const only = parseMusicXml(extractPart(xml, 'P2'), violin);
    expect(only.parts.map((p) => p.name)).toEqual(['Violín II']);
    expect(names(extractPart(xml, 'P2'))).toEqual(['Sol3']);
  });
});

describe('registro e instrumento', () => {
  it('avisa de las notas fuera del registro del instrumento activo', () => {
    const xml = score({ P1: [measure(note('C', 3) + note('D', 4) + note('C', 8), first)] });
    expect(parseMusicXml(xml, violin).parts[0].warnings).toContainEqual({
      key: 'warning.outOfRange',
      count: 2,
    });
  });

  it('no avisa si todo está en el registro', () => {
    const xml = score({ P1: [measure(note('G', 3) + note('A', 7), first)] });
    expect(warnings(xml)).toEqual([]);
  });

  it('aplica la transposición del perfil: se muestra la escrita y se compara la que suena', () => {
    const xml = score({ P1: [measure(note('D', 4) + note('E', 4), attributes(BASS))] });
    const notes = parseMusicXml(xml, fakeBass).parts[0].notes;
    expect(notes.map((n) => n.writtenMidi)).toEqual([62, 64]);
    expect(notes.map((n) => n.soundingMidi)).toEqual([48, 50]);
    expect(names(xml, fakeBass)).toEqual(['Re4', 'Mi4']);
    expect(warnings(xml, fakeBass)).toEqual([]);
  });

  it('no aplica la transposición dos veces si el MusicXML ya la incluye', () => {
    const transpose = '<transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose>';
    const xml = score({ P1: [measure(note('D', 4), attributes(BASS + transpose))] });
    expect(parseMusicXml(xml, fakeBass).parts[0].notes[0].soundingMidi).toBe(60);
    // También con el violín, que no transpone: manda lo que dice el archivo.
    expect(parseMusicXml(xml, violin).parts[0].notes[0].soundingMidi).toBe(60);
    const octave =
      '<transpose><chromatic>-2</chromatic><octave-change>-1</octave-change></transpose>';
    const low = score({ P1: [measure(note('D', 4), attributes(BASS + octave))] });
    expect(parseMusicXml(low, fakeBass).parts[0].notes[0].soundingMidi).toBe(48);
  });

  it('el registro se comprueba con la nota que suena', () => {
    const xml = score({ P1: [measure(note('C', 5), attributes(BASS))] });
    // Do5 escrito suena Si♭3 (58) en el instrumento ficticio: dentro de su registro (34–65).
    expect(warnings(xml, fakeBass)).toEqual([]);
  });

  it('avisa si la clave no es la del instrumento', () => {
    const xml = score({ P1: [measure(note('D', 4), attributes(BASS))] });
    expect(warnings(xml)).toContain('warning.clef');
  });
});

describe('archivos no válidos', () => {
  it('explica qué falla', () => {
    expect(errorKey(() => parseMusicXml('esto no es XML <<<', violin))).toBe('error.notXml');
    expect(errorKey(() => parseMusicXml('<html><body/></html>', violin))).toBe('error.notMusicXml');
    expect(errorKey(() => parseMusicXml('<score-timewise/>', violin))).toBe('error.timewise');
    expect(errorKey(() => parseMusicXml(score({ P1: [measure(rest(), first)] }), violin))).toBe(
      'error.noNotes',
    );
  });

  it('rechaza las entidades XML', () => {
    const bomb = `<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;">]><score-partwise>&b;</score-partwise>`;
    expect(errorKey(() => parseMusicXml(bomb, violin))).toBe('error.entities');
  });

  it('trata el contenido como texto, no como HTML', () => {
    const xml = score(
      { P1: [measure(note('D', 4), first)] },
      { P1: '&lt;img src=x onerror=alert(1)&gt;' },
    );
    expect(parseMusicXml(xml, violin).parts[0].name).toBe('<img src=x onerror=alert(1)>');
  });
});

describe('lectura de archivos', () => {
  const xml = score({ P1: [measure(note('D', 4) + note('E', 4), first)] });
  const container = `<?xml version="1.0"?><container><rootfiles><rootfile full-path="partitura.musicxml"/></rootfiles></container>`;

  it('lee .musicxml y .xml como texto', () => {
    expect(names(decodeScoreFile('a.musicxml', strToU8(xml)))).toEqual(['Re4', 'Mi4']);
    expect(names(decodeScoreFile('a.xml', strToU8(xml)))).toEqual(['Re4', 'Mi4']);
  });

  it('lee UTF-16 con marca de orden de bytes', () => {
    const utf16 = new Uint8Array(2 + xml.length * 2);
    utf16.set([0xff, 0xfe]);
    for (let i = 0; i < xml.length; i++) {
      utf16[2 + i * 2] = xml.charCodeAt(i) & 0xff;
      utf16[3 + i * 2] = xml.charCodeAt(i) >> 8;
    }
    expect(names(decodeScoreFile('a.xml', utf16))).toEqual(['Re4', 'Mi4']);
  });

  it('lee .mxl siguiendo el contenedor', () => {
    const mxl = zipSync({
      'META-INF/container.xml': strToU8(container),
      'otra.xml': strToU8('<nada/>'),
      'partitura.musicxml': strToU8(xml),
    });
    expect(names(decodeScoreFile('a.mxl', mxl))).toEqual(['Re4', 'Mi4']);
  });

  it('lee .mxl sin contenedor', () => {
    const mxl = zipSync({ 'partitura.xml': strToU8(xml), 'imagen.png': new Uint8Array(10) });
    expect(names(decodeScoreFile('a.mxl', mxl))).toEqual(['Re4', 'Mi4']);
  });

  it('rechaza archivos demasiado grandes', () => {
    const big = new Uint8Array(MAX_FILE_BYTES + 1);
    expect(errorKey(() => decodeScoreFile('a.xml', big))).toBe('error.tooLarge');
  });

  it('rechaza un .mxl que se descomprime en exceso', () => {
    // 25 MB de ceros ocupan unos pocos kB comprimidos.
    const bomb = zipSync({ 'bomba.xml': new Uint8Array(25 * 1024 * 1024) });
    expect(bomb.length).toBeLessThan(MAX_FILE_BYTES);
    expect(errorKey(() => decodeScoreFile('a.mxl', bomb))).toBe('error.tooLarge');
  });

  it('rechaza un .mxl con demasiadas entradas', () => {
    const many: Record<string, Uint8Array> = {};
    for (let i = 0; i < 300; i++) many[`f${i}.txt`] = new Uint8Array(1);
    expect(errorKey(() => decodeScoreFile('a.mxl', zipSync(many)))).toBe('error.tooLarge');
  });

  it('rechaza un .mxl dañado o vacío', () => {
    expect(errorKey(() => decodeScoreFile('a.mxl', strToU8('PK no soy un zip')))).toBe(
      'error.badMxl',
    );
    expect(errorKey(() => decodeScoreFile('a.mxl', strToU8(xml)))).toBe('error.badMxl');
    const empty = zipSync({ 'leeme.txt': strToU8('hola') });
    expect(errorKey(() => decodeScoreFile('a.mxl', empty))).toBe('error.badMxl');
  });
});
