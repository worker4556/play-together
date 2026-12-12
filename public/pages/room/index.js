import {
  byId,
  commandId,
  feedbackKey,
  inviteUrl,
  loadLastStart,
  loadSession,
  post,
  roomPath,
  roomUrl,
  saveLastStart,
  saveSession,
  setConnection,
  setNotice,
} from '/shared/api/index.js'
import { renderRoom } from '/widgets/room-view/index.js'
import { iconSearch } from '/shared/ui/icons.js'

byId('search-icon')?.append(iconSearch(20))

const inviteRoom = new URL(location.href).searchParams.get('room')
let session = loadSession(inviteRoom)
let games = []
let state
let stream
let pulse
let paused = false
let connected = false
let rejoined = false
let pending = false
let recoveringAt
let lastStart = session ? loadLastStart(session.roomId) : null

function redraw() {
  renderRoom({
    state,
    session,
    games,
    connected,
    rejoined,
    pending,
    paused,
    lastStart,
    onSelect: gameId => sendCommand({ type: 'select', gameId }),
    sendBoard: (type, payload) => {
      if (!connected || !state.round || state.round.finished) return
      post(roomPath(session, 'command'), {
        id: commandId(),
        type,
        launchId: state.launch.id,
        ...payload,
      }).catch(() => {})
    },
  })
}

function connect() {
  const connection = new EventSource(roomPath(session, 'events'))
  stream = connection
  byId('reconnect').hidden = true
  setConnection('Подключаемся…')
  connection.onmessage = event => {
    const snapshot = JSON.parse(event.data)
    if (connection !== stream || (state && snapshot.version < state.version)) return
    rejoined ||= !connected && !!state
    connected = true
    state = snapshot
    setNotice()
    setConnection('На связи', true)
    if (recoveringAt !== undefined) {
      byId('recovered').textContent =
        'От восстановления связи до снимка комнаты · ' +
        Math.round(performance.now() - recoveringAt) + ' мс'
      recoveringAt = undefined
    }
    redraw()
  }
  connection.onerror = () => {
    if (connection !== stream) return
    connected = false
    byId('reconnect').hidden = false
    if (connection.readyState === EventSource.CLOSED) {
      clearInterval(pulse)
      setConnection('Комната недоступна')
      setNotice('Комната недоступна. Откройте главную страницу и создайте новую.')
    } else {
      setConnection('Соединение потеряно')
      setNotice('Связь прервалась. Подключаемся снова…')
    }
    if (state) redraw()
  }
  const ping = () => fetch(roomPath(session, 'pulse'), {
    method: 'POST',
    signal: AbortSignal.timeout(1500),
  }).catch(() => {})
  pulse = setInterval(ping, 1000)
}

function reconnect() {
  paused = false
  connected = false
  recoveringAt = performance.now()
  stream?.close()
  clearInterval(pulse)
  connect()
  redraw()
}

async function sendCommand(body, replay = false) {
  if (!connected || pending) return false
  pending = true
  redraw()
  const data = replay ? body : { ...body, id: commandId() }
  if (!replay && data.type === 'start') {
    lastStart = data
    saveLastStart(session.roomId, data)
  }
  setNotice()
  try {
    await post(roomPath(session, 'command'), data)
    return true
  } catch (error) {
    setNotice(error.name === 'TimeoutError'
      ? 'Сервер не ответил. Проверьте журнал перед повтором.'
      : error.message)
    return false
  } finally {
    pending = false
    redraw()
  }
}

async function enterRoom() {
  byId('enter').disabled = true
  setNotice()
  try {
    session = await post(inviteRoom ? '/api/rooms/' + inviteRoom + '/join' : '/api/rooms')
    saveSession(session)
    history.replaceState(null, '', roomUrl(session))
    showRoom()
  } catch (error) {
    setNotice(error.message)
    byId('enter').disabled = false
  }
}

async function submitFeedback(vote) {
  const launchId = state.launch.id
  if (await sendCommand({ type: 'feedback', launchId, vote })) {
    localStorage.setItem(feedbackKey(session.roomId), launchId)
    redraw()
  }
}

function syncHeader(inRoom) {
  const search = byId('lobby-search')?.closest('.search')
  if (search) search.hidden = !inRoom
  if (!inRoom) setConnection('')
}

function showRoom() {
  byId('entry').hidden = true
  byId('room').hidden = false
  byId('invite').disabled = true
  syncHeader(true)
  connect()
}

byId('enter').onclick = enterRoom
byId('preview-invite')?.addEventListener('click', () => {
  if (session || byId('enter').disabled) return
  enterRoom()
})
byId('lobby-search').oninput = () => { if (state) redraw() }
byId('invite').onclick = async () => {
  const button = byId('invite')
  try {
    await navigator.clipboard.writeText(inviteUrl(session, state))
    button.textContent = 'Ссылка скопирована'
    setTimeout(() => { button.textContent = 'Пригласить' }, 1600)
  } catch {
    byId('invite-fallback').hidden = false
    byId('invite-url').select()
  }
}
byId('ready').onclick = () => sendCommand({
  type: 'ready',
  value: !state.members.find(member => member.id === session.memberId).ready,
  selection: state.selection,
})
byId('start').onclick = () => sendCommand({ type: 'start' })
byId('feedback-easy').onclick = () => submitFeedback('easy')
byId('feedback-difficult').onclick = () => submitFeedback('difficult')
byId('side-choice').onchange = event => sendCommand({ type: 'sideChoice', value: event.target.value })
byId('symbol-choice').onchange = event => sendCommand({ type: 'symbolChoice', value: event.target.value })
byId('next').onclick = () => sendCommand({ type: 'next' })
byId('rematch').onclick = () => sendCommand({ type: 'rematch' })
byId('reconnect').onclick = reconnect
byId('replay').onclick = () => sendCommand(lastStart, true)
byId('pause').onclick = () => {
  if (paused) {
    reconnect()
    return
  } else {
    paused = true
    connected = false
    stream.close()
    stream = undefined
    clearInterval(pulse)
    byId('reconnect').hidden = false
    setConnection('Соединение потеряно')
  }
  redraw()
}

window.addEventListener('online', () => {
  if (session && !paused && !connected) reconnect()
})
window.addEventListener('pageshow', event => {
  if (!event.persisted || !session || paused) return
  stream?.close()
  clearInterval(pulse)
  connected = false
  connect()
})

games = await fetch('/catalog.json').then(response => response.json())
if (session) {
  showRoom()
} else {
  syncHeader(false)
  if (inviteRoom) {
    byId('entry-title').textContent = 'Друг зовёт играть'
    byId('entry-text').textContent = 'Войдите в комнату, чтобы увидеть выбранную игру.'
    byId('enter').textContent = 'Войти в комнату'
    byId('entry-meta').textContent = 'Гостевой вход · слот уже ждёт вас'
  }
  byId('enter').disabled = false
}
