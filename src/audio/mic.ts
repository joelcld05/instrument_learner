import type { MessageKey } from '../i18n/index.ts';
import workletUrl from './capture-worklet.js?url&no-inline';

/** Error al abrir el micrófono, con un mensaje traducible para el usuario. */
export class MicError extends Error {
  key: MessageKey;
  constructor(key: MessageKey) {
    super(key);
    this.key = key;
  }
}

export interface Mic {
  sampleRate: number;
  close(): void;
}

/** Abre el micrófono y entrega sus muestras por bloques. Debe llamarse tras un gesto del usuario. */
export async function openMic(onBlock: (block: Float32Array) => void): Promise<Mic> {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    throw new MicError('mic.insecure');
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      // Sin procesado: la cancelación de eco, la supresión de ruido y la ganancia automática
      // deforman el sonido de un instrumento.
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch (error) {
    const name = error instanceof DOMException ? error.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new MicError('mic.denied');
    if (name === 'NotFoundError' || name === 'OverconstrainedError') {
      throw new MicError('mic.missing');
    }
    throw new MicError('mic.error');
  }
  const context = new AudioContext();
  const close = () => {
    for (const track of stream.getTracks()) track.stop();
    void context.close();
  };
  try {
    await context.audioWorklet.addModule(workletUrl);
    await context.resume();
    const capture = new AudioWorkletNode(context, 'capture');
    capture.port.onmessage = (event: MessageEvent<Float32Array>) => onBlock(event.data);
    // Se conecta a la salida con ganancia 0 para que el navegador procese el nodo sin que suene.
    const mute = new GainNode(context, { gain: 0 });
    context
      .createMediaStreamSource(stream)
      .connect(capture)
      .connect(mute)
      .connect(context.destination);
  } catch {
    close();
    throw new MicError('mic.error');
  }
  return { sampleRate: context.sampleRate, close };
}
