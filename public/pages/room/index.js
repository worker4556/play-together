import { setupMusic } from '/pages/room/music.js'
import { setupParty, spectate } from '/pages/room/party.js'
import { setupVoice } from '/pages/room/voice.js'
import {
  byId,
  commandId,
  feedbackKey,
  inviteUrl,
  loadLastStart,
  loadSession,
  post,
  roomEvents,
  roomKey,
  startKey,
  roomPath,
  roomUrl,
  saveLastStart,
  saveSession,
  setConnection,
  setNotice,
} from '/shared/api/index.js'
import { renderSportFrame } from '/widgets/arcade/index.js'
import { renderRoom } from '/widgets/room-view/index.js'
import { iconSearch } from '/shared/ui/icons.js'

byId('search-icon')?.append(iconSearch(20))

let inviteRoom = new URL(location.href).searchParams.get('room')
const profileKey = 'play-together:leaderboard-profile'
const nameKey = 'play-together:leaderboard-name'
const nicknameInput = byId('leaderboard-name')
if (!nicknameInput.value) nicknameInput.value = localStorage.getItem(nameKey) || ''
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
let chatPending = false
let lastChatId

const music = setupMusic(data => post(roomPath(session, 'command'), { ...data, id: commandId() }))
const voice = setupVoice(
  data => post(roomPath(session, 'command'), { ...data, id: commandId() }),
  call => roomPath(session, 'voice-relay') + '&call=' + encodeURIComponent(call),
)

function renderChat() {
  const panel = byId('room-chat')
  const target = byId(state?.launch ? 'match-chat' : 'lobby-chat')
  if (panel.parentElement !== target) target.append(panel)
  const messages = state?.chat || []
  const log = byId('room-chat-log')
  const last = messages.at(-1)?.id
  if (last !== lastChatId) {
    lastChatId = last
    log.replaceChildren(...messages.map(message => {
      const line = document.createElement('p')
      const author = document.createElement('strong')
      author.textContent = message.name || state.members.find(m => m.role === message.role)?.name || 'Игрок'
      line.append(author, ' · ', message.text)
      return line
    }))
    log.scrollTop = log.scrollHeight
  }
  byId('room-chat-send').disabled = !connected || !state || chatPending
}

byId('room-chat-form').onsubmit = async event => {
  event.preventDefault()
  const input = byId('room-chat-input')
  const draft = input.value
  if (!draft.trim() || !connected || !state || chatPending) return
  const status = byId('room-chat-status')
  const roomSession = session
  chatPending = true
  status.textContent = ''
  renderChat()
  try {
    await post(roomPath(session, 'command'), { id: commandId(), type: 'chat', text: draft })
    if (session === roomSession && input.value === draft) input.value = ''
  } catch (error) {
    if (session === roomSession) status.textContent = error.message || 'Не удалось отправить сообщение.'
  } finally {
    chatPending = false
    renderChat()
  }
}

const party = setupParty(sendCommand)

function redraw() {
  if (state) party(state, session, games, connected && !pending)
  renderChat()
  renderRoom({
    state,
    session,
    games,
    connected,
    rejoined,
    pending,
    paused,
    lastStart,
    onSelect: async gameId => {
      byId('lobby-search').blur()
      if (await sendCommand({ type: 'select', gameId })) {
        byId('members').scrollIntoView({ block: 'center' })
        byId('ready').focus({ preventScroll: true })
      }
    },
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

function focusGame() {
  const section = byId('launch')
  section.scrollIntoView({ block: 'start' })
  section.querySelector('canvas[tabindex]')?.focus({ preventScroll: true })
}

byId('to-game').onclick = focusGame
document.querySelector('.site-header .brand').onclick = event => {
  if (!session) return
  event.preventDefault()
  byId('room').scrollIntoView({ block: 'start' })
}
function finishLeaving() {
  if (!session) return
  const { roomId } = session
  clearInterval(pulse)
  stream?.close()
  voice.disconnect()
  music.disconnect()
  localStorage.removeItem(roomKey(roomId))
  localStorage.removeItem('play-together:join:' + roomId)
  sessionStorage.removeItem(startKey(roomId))
  if (sessionStorage.getItem('last-room') === roomId) sessionStorage.removeItem('last-room')
  session = null
  state = undefined
  stream = undefined
  connected = paused = rejoined = false
  byId('room-chat-input').value = ''
  byId('room-chat-status').textContent = ''
  renderChat()
  lastStart = recoveringAt = undefined
  inviteRoom = null
  history.replaceState({ leftLobby: true }, '', '/')
  showLobbyExit()
  byId('enter').focus()
}

function showLobbyExit() {
  byId('room').hidden = true
  byId('entry').hidden = false
  byId('last-room').hidden = true
  byId('entry-title').textContent = 'Вы вышли из лобби'
  byId('entry-text').textContent = 'Можно создать новую комнату с прежним ником.'
  byId('leaderboard-name').hidden = true
  document.querySelector('label[for="leaderboard-name"]').hidden = true
  byId('enter').textContent = 'Создать комнату'
  byId('enter').disabled = false
  byId('invite-fallback').hidden = true
  byId('diagnostics').open = false
  setNotice()
  syncHeader(false)
}

byId('leave-lobby').onclick = async () => {
  if (!connected || pending || !state || state.launch) return
  const message = state.members.length === 1 ? 'Комната закроется.'
    : state.members.find(m => m.id === session.memberId).role === 'host'
      ? 'Друг станет ведущим и сможет пригласить нового игрока.'
      : 'Ваше место освободится для другого игрока.'
  if (confirm('Выйти из лобби? ' + message) && await sendCommand({ type: 'leaveLobby' })) finishLeaving()
}

byId('leave-game').onclick = () => {
  if (!state?.launch || !connected || pending) return
  const launchId = state.launch.id
  const note = state.round.finished ? 'Результат сохранится.' : 'Партия остановится без начисления очков.'
  const series = state.series ? ' Серия завершится.' : ''
  if (confirm('Вернуть обоих игроков в лобби? ' + note + series + ' Ники и голосовой канал сохранятся.')) {
    sendCommand({ type: 'leaveGame', launchId })
  }
}
for (const back of document.querySelectorAll('[data-lobby]')) {
  back.onclick = () => byId('room').scrollIntoView({ block: 'start' })
}

const reports = byId('reports')
const frame = reports.querySelector('iframe')
byId('close-report').onclick = () => reports.close()
reports.onclose = () => frame.removeAttribute('src')
for (const link of document.querySelectorAll('a[target="_blank"]')) {
  if (!['/analytics', '/leaderboard'].includes(link.pathname)) continue
  link.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    if (!session) return location.assign(link.href)
    frame.src = link.href
    reports.showModal()
  })
}

function connect() {
  const connection = roomEvents(roomPath(session, 'events') + '&frames=1')
  connection.addEventListener('frame', event => {
    if (connection !== stream || !connected || !state?.round?.sport) return
    const frame = JSON.parse(event.data)
    if (state.launch.id !== frame.launchId || frame.version <= state.version) return
    state.version = frame.version
    state.round = frame.round
    renderSportFrame(frame.round)
  })
  connection.addEventListener('left', () => {
    if (connection === stream) finishLeaving()
  })
  connection.addEventListener('replaced', () => {
    if (connection !== stream) return
    connection.close()
    clearInterval(pulse)
    music.disconnect()
    voice.disconnect()
    connected = false
    paused = true
    byId('pause').disabled = true
    byId('reconnect').hidden = false
    setConnection('Открыто в другой вкладке')
    setNotice('Вы вошли в другой вкладке. Для игры здесь нажмите «Подключиться снова».')
    if (state) redraw()
  })
  stream = connection
  byId('pause').disabled = true
  voice.attach(connection)
  byId('reconnect').hidden = true
  setConnection('Подключаемся…')
  connection.onmessage = event => {
    const snapshot = JSON.parse(event.data)
    if (connection !== stream || (state && snapshot.version < state.version)) return
    const returning = !connected && state && state.launch?.id === snapshot.launch?.id
    if (!connected && state) rejoined = true
    connected = true
    byId('pause').disabled = false
    if (state?.launch && !snapshot.launch) byId('lobby-search').value = ''
    state = snapshot
    music.sync(state)
    voice.sync(state.members, session.memberId)
    setNotice()
    setConnection('На связи', true)
    if (recoveringAt !== undefined) {
      byId('recovered').textContent =
        'От восстановления связи до снимка комнаты · ' +
        Math.round(performance.now() - recoveringAt) + ' мс'
      recoveringAt = undefined
    }
    redraw()
    if (returning && state.launch && !state.round.finished) requestAnimationFrame(focusGame)
  }
  connection.onerror = () => {
    if (connection !== stream) return
    byId('pause').disabled = true
    if (connected) recoveringAt = performance.now()
    music.disconnect()
    voice.disconnect()
    connected = false
    byId('reconnect').hidden = false
    if (connection.readyState === EventSource.CLOSED) {
      roomUnavailable()
    } else {
      setConnection('Соединение потеряно')
      setNotice('Связь прервалась. Когда она вернётся, игра подключится сама.')
    }
    if (state) redraw()
  }
  const ping = () => fetch(roomPath(session, 'pulse'), {
    method: 'POST',
    signal: AbortSignal.timeout(1500),
  }).then(response => {
    if (stream !== connection || paused) return
    if ([403, 404].includes(response.status) &&
        response.headers.get('content-type')?.includes('application/json')) {
      connection.close()
      roomUnavailable()
      if (state) redraw()
    } else if (response.status === 409 && connected) {
      reconnect()
    }
  }).catch(() => {})
  pulse = setInterval(ping, 1000)
}

function roomUnavailable() {
  clearInterval(pulse)
  music.disconnect()
  voice.disconnect()
  connected = false
  byId('pause').disabled = true
  byId('reconnect').hidden = false
  setConnection('Комната недоступна')
  setNotice('Комната недоступна. Откройте главную страницу и создайте новую.')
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
  if (!connected || !state || pending) return false
  pending = true
  const data = replay ? body : { selection: state.selection, ...body, id: commandId() }
  redraw()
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
    if (session) redraw()
  }
}

async function enterRoom() {
  byId('enter').disabled = true
  setNotice()
  try {
    const profile = localStorage.getItem(profileKey) || commandId()
    const name = byId('leaderboard-name').value.trim()
    localStorage.setItem(profileKey, profile)
    localStorage.setItem(nameKey, name)
    const identity = { profile, name }
    if (inviteRoom) {
      // Reuse the same guest credential when the first response was lost.
      const key = 'play-together:join:' + inviteRoom
      identity.requestId = localStorage.getItem(key) || commandId()
      localStorage.setItem(key, identity.requestId)
    }
    session = await post(inviteRoom ? '/api/rooms/' + inviteRoom + '/join' : '/api/rooms', identity)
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
  sessionStorage.setItem('last-room', session.roomId)
  byId('last-room').hidden = true
  byId('entry').hidden = true
  byId('room').hidden = false
  byId('invite').disabled = true
  syncHeader(true)
  connect()
}

byId('entry-form').onsubmit = event => {
  event.preventDefault()
  if (!session && !byId('enter').disabled) enterRoom()
}
byId('pick-game').onclick = () => {
  byId('game-selection').scrollIntoView()
  byId('catalog').querySelector('button:not(:disabled)')?.focus({ preventScroll: true })
}
byId('reset-search').onclick = () => {
  byId('lobby-search').value = ''
  redraw()
  byId('lobby-search').focus()
}
byId('lobby-search').oninput = () => { if (state) redraw() }
byId('invite').onclick = async () => {
  const button = byId('invite')
  const url = new URL(inviteUrl(session, state))
  byId('invite-fallback').hidden = false
  byId('share-tip').textContent = state.lanOrigin === url.origin
    ? 'Откройте ссылку в той же сети Wi-Fi.'
    : ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      ? 'Ссылка работает только на этом компьютере.' : ''
  try {
    await navigator.clipboard.writeText(url.href)
    button.textContent = 'Ссылка скопирована'
    setTimeout(() => { button.textContent = 'Пригласить' }, 1600)
  } catch {
    byId('invite-fallback').hidden = false
    byId('invite-url').select()
    setNotice('Скопируйте выделенную ссылку и отправьте её другу.')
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

byId('return-play').onclick = reconnect
byId('reconnect').onclick = reconnect
byId('replay').onclick = () => sendCommand(lastStart, true)
byId('pause').onclick = () => {
  if (paused) {
    reconnect()
    return
  } else {
    music.disconnect()
    voice.disconnect()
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

window.addEventListener('offline', () => {
  if (!session || paused || !stream) return
  stream.close()
  stream = undefined
  clearInterval(pulse)
  music.disconnect()
  voice.disconnect()
  connected = false
  byId('pause').disabled = true
  byId('reconnect').hidden = false
  setConnection('Соединение потеряно')
  if (state) redraw()
})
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

try {
  const response = await fetch('/catalog.json', { signal: AbortSignal.timeout(9000) })
  if (!response.ok) throw new Error('Каталог недоступен')
  games = await response.json()
  if (location.hash.startsWith('#watch=')) {
    spectate(games, location.hash.slice(7))
  } else if (session) {
    showRoom()
  } else if (history.state?.leftLobby && !inviteRoom) {
    showLobbyExit()
  } else {
    syncHeader(false)
    const last = sessionStorage.getItem('last-room')
    if (!inviteRoom && loadSession(last)) {
      byId('last-room').href = roomUrl({ roomId: last })
      byId('last-room').hidden = false
    }
    if (inviteRoom) {
      byId('entry-title').textContent = 'Друг зовёт играть'
      byId('entry-text').textContent = 'Войдите по приглашению. Когда оба будете готовы, ведущий запустит игру.'
      byId('enter').textContent = 'Войти в комнату'
    }
    byId('enter').disabled = false
  }
  const intro = byId('splash')
  if (session || history.state?.leftLobby || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    intro.hidden = true
  } else {
    const wait = Math.max(0, 1350 - (performance.now() - introStart))
    intro.style.setProperty('--wait', wait + 'ms')
    intro.classList.add('loaded')
    const dismiss = () => {
      intro.hidden = true
      document.removeEventListener('keydown', dismiss)
    }
    intro.addEventListener('click', dismiss, { once: true })
    document.addEventListener('keydown', dismiss)
    setTimeout(dismiss, wait + 240)
  }
} catch (error) {
  console.error(error)
  byId('boot-status').textContent = 'Не удалось загрузить игры. Проверьте соединение.'
  byId('retry-load').hidden = false
} finally {
  clearTimeout(bootTimeout)
}
