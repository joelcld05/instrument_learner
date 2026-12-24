import { strFromU8, unzipSync } from 'fflate';
import { MAX_FILE_BYTES, MAX_UNZIPPED_BYTES, MAX_ZIP_ENTRIES } from '../config.ts';
import { ScoreError } from './musicxml.ts';

function decodeText(bytes: Uint8Array): string {
  const utf16 =
    bytes[0] === 0xff && bytes[1] === 0xfe
      ? 'utf-16le'
      : bytes[0] === 0xfe && bytes[1] === 0xff
        ? 'utf-16be'
        : null;
  return new TextDecoder(utf16 ?? 'utf-8').decode(bytes);
}

/**
 * Convierte el contenido de un archivo .musicxml, .xml o .mxl (comprimido) en texto MusicXML.
 * El archivo no es de confianza: se limita su tamaño, el número de entradas y lo que se descomprime.
 */
export function decodeScoreFile(name: string, bytes: Uint8Array): string {
  if (bytes.length > MAX_FILE_BYTES) throw new ScoreError('error.tooLarge');
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (!isZip) {
    if (/\.mxl$/i.test(name)) throw new ScoreError('error.badMxl');
    return decodeText(bytes);
  }
  let entries = 0;
  let total = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      // fflate reserva como mucho el tamaño declarado, así que este tope limita la memoria.
      filter(file) {
        if (++entries > MAX_ZIP_ENTRIES) throw new ScoreError('error.tooLarge');
        if (!/\.(xml|musicxml)$/i.test(file.name)) return false;
        total += file.originalSize;
        if (total > MAX_UNZIPPED_BYTES) throw new ScoreError('error.tooLarge');
        return true;
      },
    });
  } catch (error) {
    throw error instanceof ScoreError ? error : new ScoreError('error.badMxl');
  }
  const container = files['META-INF/container.xml'];
  const declared = container && /full-path\s*=\s*["']([^"']+)["']/.exec(strFromU8(container))?.[1];
  const path =
    declared && files[declared]
      ? declared
      : Object.keys(files).find((file) => !file.startsWith('META-INF/'));
  if (!path) throw new ScoreError('error.badMxl');
  return decodeText(files[path]);
}

export async function readScoreFile(file: File): Promise<string> {
  if (file.size > MAX_FILE_BYTES) throw new ScoreError('error.tooLarge');
  return decodeScoreFile(file.name, new Uint8Array(await file.arrayBuffer()));
}
