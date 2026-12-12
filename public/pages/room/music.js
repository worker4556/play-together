import { byId } from '/shared/api/index.js'

export function setupMusic(send) {
  const track = byId('track')
  const play = byId('music-play')
  const listen = byId('music-listen')
  const volume = byId('music-volume')
  const status = byId('music-status')
  const buffers = new Map()
  let context, gain, source, music, clockDelta
  let host = false
  let listening = false
  let pending = false
  let generation = 0

  function render() {
    const playing = music?.startedAt != null
    track.disabled = !music || !host || pending
    play.hidden = !host
    play.disabled = !music || pending
    play.textContent = playing ? 'Пауза для двоих' : 'Запустить для двоих'
    listen.hidden = !playing
    listen.textContent = listening ? 'Выключить у меня' : 'Слушать'
    status.textContent = !music ? 'Нет связи' : !playing ? (host ? 'Пауза' : 'Ждём ведущего') :
      !listening || !Number(volume.value) ? 'У вас без звука' : source ? 'Играет' : 'Загрузка…'
  }

  function unlock() {
    if (!context) {
      context = new AudioContext()
      gain = context.createGain()
      gain.gain.value = Number(volume.value) / 100
      gain.connect(context.destination)
    }
    return context.resume()
  }

  function stop() {
    generation++
    source?.stop()
    source?.disconnect()
    source = null
  }

  async function load(id) {
    const response = await fetch('/music/' + id + '.mp3', { signal: AbortSignal.timeout(12000) })
    if (!response.ok) throw new Error('Трек недоступен')
    return context.decodeAudioData(await response.arrayBuffer())
  }

  async function update() {
    stop()
    render()
    if (!listening || music?.startedAt == null) return
    const token = generation
    const id = music.track
    try {
      if (!buffers.has(id)) buffers.set(id, load(id))
      const buffer = await buffers.get(id)
      if (token !== generation) return
      const elapsed = performance.now() + clockDelta - music.startedAt
      source = context.createBufferSource()
      source.buffer = buffer
      source.loop = true
      source.connect(gain)
      source.start(0, Math.max(0, music.offset + elapsed) / 1000 % buffer.duration)
      render()
    } catch {
      buffers.delete(id)
      if (token !== generation) return
      listening = false
      stop()
      render()
      status.textContent = 'Ошибка звука. Нажмите «Слушать».'
    }
  }

  async function change(id, playing) {
    if (!music || pending || !host) return
    pending = true
    render()
    try {
      if (playing && !context) {
        await unlock()
        listening = true
      }
      if (music) await send({ type: 'music', track: id, playing, revision: music.revision })
    } catch {
      if (music) track.value = music.track
      status.textContent = 'Не удалось обновить плеер'
      return
    } finally {
      pending = false
      play.disabled = track.disabled = !music || !host
    }
    render()
  }

  play.onclick = () => change(track.value, music.startedAt === null)
  track.onchange = () => change(track.value, music.startedAt !== null)
  listen.onclick = async () => {
    try {
      if (!listening) await unlock()
      listening = !listening
      update()
    } catch { status.textContent = 'Браузер заблокировал звук' }
  }
  volume.oninput = () => {
    if (gain) gain.gain.setTargetAtTime(Number(volume.value) / 100, context.currentTime, .02)
    render()
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && music && listening) update()
  })
  function disconnect() {
    music = null
    update()
  }
  window.addEventListener('pagehide', disconnect)
  return {
    disconnect,
    sync(state) {
      clockDelta = state.serverTime - performance.now()
      if (music?.revision === state.music.revision) return
      host = !!state.watchKey
      music = state.music
      track.value = music.track
      update()
    },
  }
}
