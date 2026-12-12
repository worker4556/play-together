import { showArcade } from './arcade.js'

const byId = id => document.getElementById(id)
const inviteRoom = new URL(location.href).searchParams.get('room')
const roomKey = id => 'play-together:room:' + id
const startKey = id => 'play-together:start:' + id
let session = inviteRoom && JSON.parse(localStorage.getItem(roomKey(inviteRoom)))
let state
let stream
let pulse
let paused = false
let connected = false
let pending = false
let recoveringAt
let games
let lastStart = session && JSON.parse(sessionStorage.getItem(startKey(session.roomId)))

function notice(message = '') {
  byId('notice').textContent = message
  byId('notice').hidden = !message
}

async function post(path, data = {}) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(5000),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error)
  return result
}

function path(action) {
  return '/api/rooms/' + session.roomId + '/' + action + '?token=' + encodeURIComponent(session.token)
}

function roomUrl(path = '/') {
  const url = new URL(path, location.origin)
  url.searchParams.set('room', session.roomId)
  return url.href
}

function inviteUrl() {
  return roomUrl(state?.pilotEntry ?? '/')
}

function commandId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

function connectionLabel(label, live = false) {
  const node = byId('connection')
  node.textContent = label
  node.classList.toggle('live', live)
}

function connect() {
  const connection = new EventSource(path('events'))
  stream = connection
  connectionLabel('Подключаемся…')
  connection.onmessage = event => {
    const snapshot = JSON.parse(event.data)
    if (connection !== stream || (state && snapshot.version < state.version)) return
    connected = true
    state = snapshot
    notice()
    connectionLabel('На связи', true)
    if (recoveringAt !== undefined) {
      byId('recovered').textContent = 'От восстановления связи до снимка комнаты · ' +
        Math.round(performance.now() - recoveringAt) + ' мс'
      recoveringAt = undefined
    }
    render()
  }
  connection.onerror = () => {
    if (connection !== stream) return
    connected = false
    if (connection.readyState === EventSource.CLOSED) {
      clearInterval(pulse)
      connectionLabel('Комната недоступна')
      notice('Комната недоступна. Откройте главную страницу и создайте новую.')
    } else {
      connectionLabel('Соединение потеряно')
      notice('Связь прервалась. Подключаемся снова…')
    }
    if (state) render()
  }
  const ping = () => fetch(path('pulse'), { method: 'POST', signal: AbortSignal.timeout(1500) }).catch(() => {})
  pulse = setInterval(ping, 1000)
}

function arcadeInput(wave, slot) {
  if (!connected || !state.round || state.round.finished) return
  post(path('command'), {
    id: commandId(), type: 'arcade', launchId: state.launch.id, wave, slot,
  }).catch(() => {})
}

function chessInput(from, to, promotion) {
  if (!connected || !state.round || state.round.finished) return
  post(path('command'), {
    id: commandId(), type: 'chess', launchId: state.launch.id, from, to, promotion,
  }).catch(() => {})
}

function checkersInput(from, to) {
  if (!connected || !state.round || state.round.finished) return
  post(path('command'), {
    id: commandId(), type: 'checkers', launchId: state.launch.id, from, to,
  }).catch(() => {})
}

function ticTacToeInput(cell) {
  if (!connected || !state.round || state.round.finished) return
  post(path('command'), {
    id: commandId(), type: 'ticTacToe', launchId: state.launch.id, cell,
  }).catch(() => {})
}

function backgammonRoll() {
  if (!connected || !state.round || state.round.finished) return
  post(path('command'), { id: commandId(), type: 'backgammonRoll', launchId: state.launch.id }).catch(() => {})
}

function backgammonMove(from, to, die) {
  if (!connected || !state.round || state.round.finished) return
  post(path('command'), { id: commandId(), type: 'backgammonMove', launchId: state.launch.id, from, to, die }).catch(() => {})
}

function unoInput(action) {
  if (!connected || !state.round || state.round.finished) return
  post(path('command'), { id: commandId(), type: 'uno', launchId: state.launch.id, ...action }).catch(() => {})
}

function seaBattleInput(action) {
  if (!connected || !state.round || state.round.finished) return
  post(path('command'), { id: commandId(), type: 'seaBattle', launchId: state.launch.id, ...action }).catch(() => {})
}

function carcassonneInput(action) {
  if (!connected || !state.round || state.round.finished) return
  post(path('command'), { id: commandId(), type: 'carcassonne', launchId: state.launch.id, ...action }).catch(() => {})
}

async function command(body, replay = false) {
  if (!connected || pending) return
  pending = true
  render()
  const data = replay ? body : { ...body, id: commandId() }
  if (!replay && data.type === 'start') {
    lastStart = data
    sessionStorage.setItem(startKey(session.roomId), JSON.stringify(data))
  }
  notice()
  try {
    await post(path('command'), data)
    return true
  } catch (error) {
    notice(error.name === 'TimeoutError' ? 'Сервер не ответил. Проверьте журнал перед повтором.' : error.message)
    return false
  } finally {
    pending = false
    render()
  }
}

function element(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text) node.textContent = text
  return node
}

function render() {
  if (!state) return
  const me = state.members.find(member => member.id === session.memberId)
  const host = me.role === 'host'
  const chooser = me.role === state.chooser
  const bothReady = state.members.length === 2 && state.members.every(member => member.connected && member.ready)
  const editable = connected && chooser && !state.launch && !pending
  const hint = nextStep(host, chooser, bothReady)
  const focusedGame = document.activeElement?.dataset.game
  const catalogButtons = games.map(game => {
    const external = !!game.externalUrl
    const selected = state.gameId === game.id
    const button = element(external ? 'a' : 'button', 'game')
    button.dataset.game = game.id
    if (external) {
      button.href = game.externalUrl
      button.target = '_blank'
      button.rel = 'noopener'
      button.setAttribute('aria-label', game.title + ' · открыть отдельную игру')
    } else {
      button.disabled = !editable
      button.setAttribute('aria-pressed', String(selected))
    }
    const symbol = element('span', 'game-symbol ' + game.id, game.symbol)
    symbol.setAttribute('aria-hidden', 'true')
    const copy = element('span', 'game-copy')
    copy.append(element('strong', '', game.title), element('span', 'muted', game.category + ' · ' + game.detail))
    button.append(symbol, copy)
    if (external) button.append(element('span', 'selected', 'Открыть ↗'))
    else if (selected) button.append(element('span', 'selected', 'Выбрана'))
    if (!external) button.onclick = () => command({ type: 'select', gameId: game.id })
    return button
  })
  byId('catalog').replaceChildren(...catalogButtons)
  byId('side-choice-wrap').hidden = !['chess', 'checkers', 'backgammon'].includes(state.gameId) || !!state.launch
  byId('side-choice').value = state.sideChoice || 'random'
  byId('side-choice').disabled = !host || !connected || pending
  byId('symbol-choice-wrap').hidden = state.gameId !== 'tic-tac-toe' || !!state.launch
  byId('symbol-choice').value = state.symbolChoice || 'random'
  byId('symbol-choice').disabled = !host || !connected || pending
  if (focusedGame && editable) catalogButtons.find(button => button.dataset.game === focusedGame)?.focus({ preventScroll: true })
  byId('game-selection').hidden = !!state.launch
  byId('catalog-hint').textContent = chooser ? 'Сейчас ваш ход выбрать игру.' : 'Следующую игру выбирает напарник.'
  byId('hint').textContent = hint
  byId('invite').hidden = !host
  byId('invite').disabled = !connected
  byId('invite-url').value = inviteUrl()
  byId('room-code').textContent = 'Комната ' + state.id.slice(0, 6).toUpperCase()
  byId('members').replaceChildren(...['host', 'guest'].map(role => memberRow(state.members.find(member => member.role === role), role, me)))
  byId('ready').hidden = !!state.launch
  byId('ready').disabled = !connected || pending || !state.gameId
  byId('ready').textContent = me.ready ? 'Снять готовность' : 'Готов'
  byId('start').hidden = !host || !!state.launch
  byId('start').disabled = !connected || pending || !bothReady
  byId('next').hidden = !host || !state.round?.finished
  byId('next').textContent = state.chooser === 'host' ? 'Передать выбор другу' : 'Вернуть выбор ведущему'
  byId('next').disabled = !connected || pending
  byId('launch').hidden = !state.launch
  showArcade(state, me.role, connected, { arcade: arcadeInput, chess: chessInput, checkers: checkersInput, ticTacToe: ticTacToeInput, backgammonRoll, backgammonMove, uno: unoInput, seaBattle: seaBattleInput, carcassonne: carcassonneInput,
    billiards: (angle, power) => post(path('command'), { id: commandId(), type: 'billiards', launchId: state.launch.id, angle, power }).catch(() => {}),
    cards: (index, revision) => post(path('command'), { id: commandId(), type: 'cards', launchId: state.launch.id, index, revision }).catch(() => {}),
  })
  if (state.launch) {
    const game = games.find(game => game.id === state.launch.gameId)
    byId('launch-label').textContent = 'Старт ' + state.launch.id.slice(0, 8).toUpperCase()
    byId('launch-title').textContent = game.title
    byId('launch-description').textContent = game.controls
    byId('feedback').hidden = !state.round.finished
    const voted = localStorage.getItem(feedbackKey()) === state.launch.id
    byId('feedback-controls').hidden = voted
    byId('feedback-saved').hidden = !voted
    byId('feedback-easy').disabled = !connected || pending
    byId('feedback-difficult').disabled = !connected || pending
  }
  byId('demo-controls').hidden = !state.demo
  byId('pause').textContent = paused ? 'Восстановить связь' : 'Имитировать потерю связи'
  byId('replay').disabled = !connected || pending || !lastStart
  byId('events').replaceChildren(...state.log.slice().reverse().map(entry => {
    const item = element('li', 'event')
    const time = new Date(entry.at).toLocaleTimeString('ru-RU')
    item.append(element('span', 'muted', time + ' · ' + entry.n), element('span', '', eventLabel(entry)))
    return item
  }))
}

function nextStep(host, chooser, bothReady) {
  if (!connected) return 'Дождитесь восстановления связи.'
  if (state.launch) return state.round.finished
    ? (host ? 'Передайте ход выбора следующему игроку.' : 'Ведущий передаст ход выбора.')
    : state.round.cards ? 'Доступные действия показаны под картами.' : 'Сыграйте на общий результат.'
  if (!state.gameId) return chooser ? 'Выберите игру.' : 'Дождитесь выбора игры.'
  if (bothReady) return host ? 'Оба готовы. Можно начинать.' : 'Оба готовы. Ведущий запустит игру.'
  if (state.members.length < 2) return 'Откройте ссылку приглашения во втором профиле.'
  if (state.members.some(member => !member.connected)) return 'Ждём восстановления связи у игрока.'
  return 'Подтвердите готовность на обоих экранах.'
}

function memberRow(member, role, me) {
  const row = element('li', 'member')
  const isHost = role === 'host'
  const text = !member ? 'Ждём друга' : !member.connected ? 'Соединение потеряно' : member.ready ? 'Готов' : 'Подключён'
  const content = element('div')
  content.append(
    element('strong', '', (isHost ? 'Ведущий' : 'Друг') + (member?.id === me.id ? ' · вы' : '')),
    element('span', 'member-status' + (member?.ready ? ' is-ready' : ''), text),
  )
  row.append(element('span', 'avatar' + (isHost ? ' host' : ''), isHost ? 'В' : 'Д'), content)
  return row
}

function eventLabel({ name, role, detail }) {
  const label = role === 'host' ? 'Ведущий' : 'Друг'
  switch (name) {
    case 'connect': return label + ' подключился'
    case 'disconnect': return label + ' потерял связь'
    case 'reconnect': return label + ' вернулся · ' + detail.offlineMs + ' мс вне комнаты'
    case 'select': return label + ' выбрал игру · ' + games.find(game => game.id === detail.gameId).title
    case 'sideChoice': return 'Ведущий выбрал цвет · ' + ({ 'host-white':'белые', 'host-black':'чёрные', random:'случайно' }[detail.value])
    case 'symbolChoice': return 'Ведущий выбрал символ · ' + ({ 'host-x':'X', 'host-o':'O', random:'случайно' }[detail.value])
    case 'ready': return label + (detail.value ? ' готов' : ' снял готовность')
    case 'start': return 'Совместный старт · ' + detail.launchId.slice(0, 8).toUpperCase()
    case 'finish': return detail.result || 'Раунд завершён · командный счёт ' + detail.score
    case 'duplicate': return 'Повтор команды обработан без нового действия · ' + detail.type
    case 'next': return 'Выбор передан · ' + (detail.chooser === 'guest' ? 'другу' : 'ведущему')
    default: return name
  }
}

async function enterRoom() {
  byId('enter').disabled = true
  notice()
  try {
    session = await post(inviteRoom ? '/api/rooms/' + inviteRoom + '/join' : '/api/rooms')
    localStorage.setItem(roomKey(session.roomId), JSON.stringify(session))
    history.replaceState(null, '', roomUrl())
    showRoom()
  } catch (error) {
    notice(error.message)
    byId('enter').disabled = false
  }
}

function feedbackKey() {
  return 'play-together:feedback:' + session.roomId
}

async function submitFeedback(vote) {
  const launchId = state.launch.id
  if (await command({ type: 'feedback', launchId, vote })) {
    localStorage.setItem(feedbackKey(), launchId)
    render()
  }
}

function showRoom() {
  byId('entry').hidden = true
  byId('room').hidden = false
  byId('invite').disabled = true
  connect()
}

byId('enter').onclick = enterRoom
byId('invite').onclick = async () => {
  const button = byId('invite')
  try {
    await navigator.clipboard.writeText(inviteUrl())
    button.textContent = 'Ссылка скопирована'
  } catch {
    byId('invite-fallback').hidden = false
    byId('invite-url').select()
  }
}
byId('ready').onclick = () => command({
  type: 'ready', value: !state.members.find(member => member.id === session.memberId).ready, selection: state.selection,
})
byId('start').onclick = () => command({ type: 'start' })
byId('feedback-easy').onclick = () => submitFeedback('easy')
byId('feedback-difficult').onclick = () => submitFeedback('difficult')
byId('side-choice').onchange = event => command({ type: 'sideChoice', value: event.target.value })
byId('symbol-choice').onchange = event => command({ type: 'symbolChoice', value: event.target.value })
byId('next').onclick = () => command({ type: 'next' })
byId('replay').onclick = () => command(lastStart, true)
byId('pause').onclick = () => {
  if (paused) {
    paused = false
    recoveringAt = performance.now()
    connect()
  } else {
    paused = true
    connected = false
    stream.close()
    stream = undefined
    clearInterval(pulse)
    connectionLabel('Соединение потеряно')
  }
  render()
}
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
  if (inviteRoom) {
    byId('entry-label').textContent = 'Приглашение'
    byId('entry-title').textContent = 'Друг зовёт играть'
    byId('entry-text').textContent = 'Войдите в комнату, чтобы увидеть выбранную игру.'
    byId('enter').textContent = 'Войти в комнату'
  }
  byId('enter').disabled = false
}
