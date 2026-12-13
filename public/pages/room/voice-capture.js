class VoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.packet = new Int16Array(640)
    this.offset = 0
    this.phase = 0
    this.sum = 0
    this.count = 0
  }

  process(inputs) {
    const channel = inputs[0]?.[0]
    if (!channel) return true
    for (const sample of channel) {
      this.sum += sample
      this.count++
      this.phase += 16000
      if (this.phase < sampleRate) continue
      this.phase -= sampleRate
      const average = Math.max(-1, Math.min(1, this.sum / this.count))
      this.packet[this.offset++] = average * 32767
      this.sum = this.count = 0
      if (this.offset === this.packet.length) {
        this.port.postMessage(this.packet.buffer, [this.packet.buffer])
        this.packet = new Int16Array(640)
        this.offset = 0
      }
    }
    return true
  }
}

registerProcessor('voice-capture', VoiceCapture)
