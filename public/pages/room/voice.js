import { byId, commandId } from '/shared/api/index.js'
import { openVoiceRelay } from './voice-relay.js'

export function setupVoice(send, relayPath) {
  const join = byId('voice-join')
  const mode = byId('voice-mode')
  const talk = byId('voice-talk')
  const audio = byId('voice-audio')
  const play = byId('voice-play')
  const status = byId('voice-status')
  const toast = byId('signal-toast')
  const buttons = [...document.querySelectorAll('[data-ping]')]
  let connection, mic, call, peer, remoteCall, timer, toastTimer
  let context, relay, relayTimer
  let usingRelay = false
  let relayUnavailable = false
  let host = false
  let message = ''
  let online = false
  let lastState

  function notify(text) {
    toast.textContent = text
    toast.hidden = false
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { toast.hidden = true }, 2500)
  }

  for (const button of buttons) {
    button.onclick = async () => {
      try {
        await send({ type: 'ping', key: button.dataset.ping })
        notify('Вы · ' + button.textContent)
      } catch (error) { notify(error.message) }
    }
  }

  function render() {
    join.disabled = !online
    join.textContent = call ? 'Выйти из канала' : 'Войти в голосовой канал'
    talk.hidden = !mic
    const live = !!mic?.enabled
    talk.setAttribute('aria-pressed', String(live))
    talk.textContent = mode.value === 'hold' ? 'Удерживать для речи' :
      live ? 'Выключить микрофон' : 'Включить микрофон'
    const channel = usingRelay ? 'На связи через сервер' :
      peer?.connectionState === 'connected' ? 'На связи' :
      peer ? 'Соединяемся…' : 'Ждём друга'
    status.textContent = message || (mic ? channel + (live ? ' · Микрофон включён' : ' · Без звука') :
      remoteCall ? 'Друг в голосовом канале' : 'Микрофон выключен')
  }

  function enable(value) {
    if (!mic) return
    mic.enabled = value
    render()
  }

  function closeDirect() {
    clearTimeout(timer)
    const previous = peer
    peer = null
    previous?.close()
    audio.srcObject = null
    play.hidden = true
  }

  function closePeer() {
    closeDirect()
    clearTimeout(relayTimer)
    relay?.close()
    relay = null
    usingRelay = relayUnavailable = false
  }

  function leave(reason = '') {
    if (online && mic) send({ type: 'voice', call: null }).catch(() => {})
    call = null
    closePeer()
    mic?.stop()
    mic = null
    context?.close().catch(() => {})
    context = null
    message = reason
    render()
  }

  async function describe(pc, description) {
    // Send one complete SDP after gathering candidates, with a bound for slow STUN.
    const gathered = new Promise(resolve => {
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') resolve()
      }
    })
    await pc.setLocalDescription(description)
    await Promise.race([gathered, new Promise(resolve => setTimeout(resolve, 3200))])
    if (pc === peer) await send({ type: 'signal', from: call, to: remoteCall, sdp: pc.localDescription.sdp })
  }

  function requestRelay() {
    if (usingRelay || relayTimer) return
    if (!relay || relayUnavailable) return leave('Нет голосовой связи. Войдите в канал снова.')
    message = 'Пробуем подключить голос через сервер…'
    render()
    relay.activate()
    relayTimer = setTimeout(() => leave('Нет голосовой связи. Войдите в канал снова.'), 7000)
  }

  function failed(pc) {
    if (pc === peer) requestRelay()
  }

  async function listen() {
    const source = audio.srcObject
    try {
      await audio.play()
      play.hidden = true
    } catch { if (source && source === audio.srcObject) play.hidden = false }
  }
  play.onclick = () => {
    if (!usingRelay) return listen()
    context.resume().then(() => { play.hidden = context.state === 'running' }).catch(() => {})
  }

  async function pair() {
    if (context?.audioWorklet) {
      const currentCall = call
      const currentPeer = remoteCall
      const isCurrent = () => call === currentCall && remoteCall === currentPeer
      relay = openVoiceRelay(relayPath(call), context, mic, {
        onActive() {
          if (!isCurrent()) return
          clearTimeout(relayTimer)
          relayTimer = null
          closeDirect()
          usingRelay = true
          message = 'Подключаем звук…'
          render()
        },
        onMediaReady(running) {
          if (!isCurrent()) return
          message = ''
          play.hidden = running
          render()
        },
        onFailure() {
          if (!isCurrent()) return
          if (usingRelay || relayTimer) leave('Нет голосовой связи. Войдите в канал снова.')
          else relayUnavailable = true
        },
      })
    }
    const pc = peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
    timer = setTimeout(() => failed(pc), 10000)
    pc.onconnectionstatechange = () => {
      if (pc !== peer) return
      if (pc.connectionState === 'failed') return failed(pc)
      if (pc.connectionState === 'connected') {
        clearTimeout(timer)
        clearTimeout(relayTimer)
        relayTimer = null
        message = ''
      }
      if (pc.connectionState === 'disconnected') {
        clearTimeout(timer)
        timer = setTimeout(() => failed(pc), 4000)
      }
      render()
    }
    pc.ontrack = event => {
      if (pc !== peer) return
      audio.srcObject = new MediaStream([event.track])
      listen()
    }
    pc.addTrack(mic)
    render()
    if (host) await describe(pc, await pc.createOffer())
  }

  async function receive(data) {
    const pc = peer
    if (!pc || data.from !== remoteCall || data.to !== call) return
    try {
      await pc.setRemoteDescription({ type: host ? 'answer' : 'offer', sdp: data.sdp })
      if (!host && pc === peer) await describe(pc, await pc.createAnswer())
    } catch { failed(pc) }
  }

  join.onclick = async () => {
    if (call) return leave()
    if (!window.isSecureContext) {
      return leave('Эта ссылка открыта по HTTP. Попросите ведущего создать комнату по HTTPS и отправить новое приглашение.')
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
      return leave('Откройте приглашение в Chrome или Safari с поддержкой микрофона.')
    }
    const id = call = commandId()
    message = 'Разрешите доступ к микрофону'
    render()
    try {
      const Audio = window.AudioContext || window.webkitAudioContext
      if (Audio) {
        try {
          context = new Audio()
          context.resume().catch(() => {})
        } catch { context = null }
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      const [track] = stream.getAudioTracks()
      if (id !== call) return track.stop()
      mic = track
      mic.onended = () => { if (id === call) leave('Микрофон отключён') }
      message = ''
      enable(mode.value === 'open')
      await send({ type: 'voice', call: id })
    } catch {
      if (id === call) leave(mic ? 'Не удалось войти в канал' : 'Проверьте доступ к микрофону')
    }
  }

  mode.onchange = () => enable(mode.value === 'open')
  const release = () => { if (mode.value === 'hold') enable(false) }
  talk.onpointerdown = event => {
    if (mode.value !== 'hold') return
    talk.setPointerCapture(event.pointerId)
    enable(true)
  }
  talk.onpointerup = talk.onpointercancel = talk.onlostpointercapture = release
  talk.onclick = () => { if (mode.value !== 'hold' && mic) enable(!mic.enabled) }
  window.addEventListener('keydown', event => {
    if (!mic || event.code !== 'KeyV' || event.repeat || event.ctrlKey || event.metaKey || event.altKey ||
        event.target.closest?.('input,textarea,select,[contenteditable]')) return
    if (mode.value !== 'open') enable(mode.value === 'hold' || !mic.enabled)
  })
  window.addEventListener('keyup', event => { if (event.code === 'KeyV') release() })
  window.addEventListener('blur', release)
  window.addEventListener('pagehide', disconnect)

  function disconnect() {
    lastState = null
    online = false
    remoteCall = null
    buttons.forEach(button => { button.disabled = true })
    leave(call ? 'Канал закрыт. Войдите снова.' : '')
  }

  return {
    disconnect,
    attach(source) {
      connection = source
      source.addEventListener('signal', event => {
        if (online && source === connection) receive(JSON.parse(event.data))
      })
      source.addEventListener('ping', event => {
        if (!online || source !== connection) return
        const { key } = JSON.parse(event.data)
        const button = buttons.find(item => item.dataset.ping === key)
        if (button) notify('Друг · ' + button.textContent)
      })
    },
    sync(members, id) {
      online = true
      const me = members.find(member => member.id === id)
      const other = members.find(member => member.id !== id)
      host = me.role === 'host'
      const state = [me.voice, other?.voice, other?.connected].join('|')
      if (lastState === state) return
      lastState = state
      buttons.forEach(button => { button.disabled = !other?.connected })
      if (remoteCall !== other?.voice) {
        closePeer()
        remoteCall = other?.voice
        if (mic && !remoteCall) enable(false)
      }
      if (mic && me.voice === call && remoteCall && !peer && !usingRelay) {
        if (mode.value === 'open' && !mic.enabled) mode.value = 'toggle'
        pair().catch(() => { if (call === me.voice) failed(peer) })
      }
      render()
    },
  }
}
