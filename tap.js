// Runs beside the page and hands over what the microphone hears, a small piece at a time.
class Tap extends AudioWorkletProcessor {
  process(inputs) { const sound = inputs[0][0]; if (sound) this.port.postMessage(sound.slice()); return true; }
}
registerProcessor('tap', Tap);
