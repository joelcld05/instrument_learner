import { PitchDetector } from 'pitchy';
import { midiToFreq } from '../core/pitch.ts';
import type { InstrumentProfile } from '../instruments/types.ts';

export interface Reading {
  /** Milisegundos desde la primera muestra recibida. */
  t: number;
  freq: number;
  clarity: number;
  /** Volumen RMS en dBFS de la mitad más reciente de la ventana. */
  db: number;
  /** Hay una altura fiable: volumen y claridad suficientes, y dentro del registro. */
  voiced: boolean;
}

/**
 * Detector de altura sobre una ventana deslizante. Recibe bloques de muestras de cualquier tamaño
 * y emite una lectura cada cuarto de ventana. No depende del navegador: sirve igual con el
 * micrófono, con audio sintético y con un WAV.
 */
export function createDetector(sampleRate: number, profile: InstrumentProfile) {
  const params = profile.detection;
  const size = Math.round((params.windowMs * sampleRate) / 1000);
  const hop = Math.max(1, size >> 2);
  const pitchy = PitchDetector.forFloat32Array(size);
  const window = new Float32Array(size);
  // Margen de un semitono: mover el La4 entre 430 y 450 Hz desplaza el registro menos de 40 cents.
  const minHz = midiToFreq(profile.range.minMidi - 1);
  const maxHz = midiToFreq(profile.range.maxMidi + 1);
  let total = 0;
  let sinceHop = 0;

  function analyse(): Reading {
    let sum = 0;
    const half = size >> 1;
    for (let i = half; i < size; i++) sum += window[i] * window[i];
    const db = Math.max(-120, 10 * Math.log10(sum / (size - half)));
    const t = (total / sampleRate) * 1000;
    if (db < params.minDb) return { t, freq: 0, clarity: 0, db, voiced: false };
    const [freq, clarity] = pitchy.findPitch(window, sampleRate);
    const voiced = clarity >= params.clarityMin && freq >= minHz && freq <= maxHz;
    return { t, freq, clarity, db, voiced };
  }

  return {
    push(block: Float32Array, onReading: (reading: Reading) => void): void {
      let offset = 0;
      while (offset < block.length) {
        const n = Math.min(hop - sinceHop, block.length - offset);
        window.copyWithin(0, n);
        window.set(block.subarray(offset, offset + n), size - n);
        offset += n;
        total += n;
        sinceHop += n;
        if (sinceHop === hop) {
          sinceHop = 0;
          if (total >= size) onReading(analyse());
        }
      }
    },
  };
}
