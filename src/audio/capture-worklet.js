// Se ejecuta en el hilo de audio. Solo reenvía las muestras del micrófono: todo el análisis
// se hace fuera, con el mismo código que usan las pruebas.
class Capture extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (channel) this.port.postMessage(channel.slice());
    return true;
  }
}

registerProcessor('capture', Capture);
