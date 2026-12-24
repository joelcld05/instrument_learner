// WAV mínimo: escribe PCM de 16 bits mono y lee PCM de 16/24/32 bits o coma flotante de 32.

export function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  ascii(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(s * 32767), true);
  }
  return buffer;
}

/** Devuelve el primer canal. Lanza un Error si el archivo no es un WAV admitido. */
export function decodeWav(buffer: ArrayBuffer): { sampleRate: number; samples: Float32Array } {
  const view = new DataView(buffer);
  const tag = (offset: number) => String.fromCharCode(...new Uint8Array(buffer, offset, 4));
  if (buffer.byteLength < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') {
    throw new Error('No es un archivo WAV');
  }
  let format = 0;
  let channels = 1;
  let sampleRate = 0;
  let bits = 0;
  for (let offset = 12; offset + 8 <= buffer.byteLength; ) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === 'fmt ') {
      format = view.getUint16(body, true);
      channels = view.getUint16(body + 2, true);
      sampleRate = view.getUint32(body + 4, true);
      bits = view.getUint16(body + 14, true);
      if (format === 0xfffe) format = view.getUint16(body + 24, true); // WAVE_FORMAT_EXTENSIBLE
    } else if (id === 'data') {
      const bytes = bits / 8;
      const isFloat = format === 3 && bits === 32;
      if (!sampleRate || !channels || !(isFloat || (format === 1 && [16, 24, 32].includes(bits)))) {
        throw new Error('Formato WAV no admitido');
      }
      const frames = Math.floor(Math.min(size, buffer.byteLength - body) / (bytes * channels));
      const samples = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        const at = body + i * bytes * channels;
        if (isFloat) samples[i] = view.getFloat32(at, true);
        else if (bits === 16) samples[i] = view.getInt16(at, true) / 32768;
        else if (bits === 32) samples[i] = view.getInt32(at, true) / 2147483648;
        else samples[i] = ((view.getInt8(at + 2) << 16) | view.getUint16(at, true)) / 8388608;
      }
      return { sampleRate, samples };
    }
    offset = body + size + (size % 2);
  }
  throw new Error('El WAV no contiene audio');
}
