export function openVoiceRelay(path, context, mic, { onActive, onMediaReady, onFailure }) {
  const url = new URL(path, location.origin)
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  const socket = new WebSocket(url)
  socket.binaryType = 'arraybuffer'
  let active = false
  let requested = false
  let closed = false
  let source, capture, playbackTime
  const playing = new Set()

  function activate() {
    requested = true
    if (socket.readyState === WebSocket.OPEN) socket.send('activate')
  }
  socket.onopen = () => { if (requested) activate() }
  socket.onclose = () => onFailure()

  async function captureMicrophone() {
    await context.audioWorklet.addModule('/pages/room/voice-capture.js')
    if (closed) return
    source = context.createMediaStreamSource(new MediaStream([mic]))
    capture = new AudioWorkletNode(context, 'voice-capture')
    capture.port.onmessage = ({ data }) => {
      if (mic.enabled && socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 8192) socket.send(data)
    }
    // The processor outputs silence. Connecting keeps the audio graph running.
    source.connect(capture).connect(context.destination)
    onMediaReady(context.state === 'running')
  }

  socket.onmessage = ({ data }) => {
    if (closed) return
    if (data === 'active' && !active) {
      active = true
      onActive()
      captureMicrophone().catch(onFailure)
      return
    }
    if (!active || !(data instanceof ArrayBuffer) || data.byteLength !== 1280 || context.state !== 'running') return
    const samples = new Int16Array(data)
    const buffer = context.createBuffer(1, samples.length, 16000)
    const output = buffer.getChannelData(0)
    for (let i = 0; i < samples.length; i++) output[i] = samples[i] / 32768
    const now = context.currentTime
    if (!playbackTime || playbackTime < now) playbackTime = now + .06
    if (playbackTime > now + .24) return
    const node = context.createBufferSource()
    node.buffer = buffer
    node.connect(context.destination)
    playing.add(node)
    node.onended = () => { playing.delete(node); node.disconnect() }
    node.start(playbackTime)
    playbackTime += buffer.duration
  }

  return {
    activate,
    close() {
      closed = true
      socket.onclose = null
      socket.close()
      source?.disconnect()
      if (capture) capture.port.onmessage = null
      for (const node of playing) node.stop()
      playing.clear()
    },
  }
}
