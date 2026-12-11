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
    if (!state.launch || state.demo) return
    const launchKey = 'play-together:opened:' + state.launch.id
    if (sessionStorage.getItem(launchKey)) return
    sessionStorage.setItem(launchKey, '1')
    // Same-tab navigation works even on a server event without a browser gesture.
    location.assign(launchUrl())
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

function launchUrl() {
  return path('launch') + '&id=' + encodeURIComponent(state.launch.id)
}

async function command(body, replay = false) {
  if (!connected || pending) return
  pending = true
  render()
  const data = replay ? body : { ...body, id: crypto.randomUUID() }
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
  const bothReady = state.members.length === 2 && state.members.every(member => member.connected && member.ready)
  const editable = connected && host && !state.launch && !pending
  const hint = nextStep(host, bothReady)
  const focusedGame = document.activeElement?.dataset.game
  const catalogButtons = games.map(game => {
    const selected = state.gameId === game.id
    const button = element('button', 'game')
    button.dataset.game = game.id
    button.disabled = !editable
    button.setAttribute('aria-pressed', String(selected))
    const symbol = element('span', 'game-symbol ' + game.id, game.symbol)
    symbol.setAttribute('aria-hidden', 'true')
    const copy = element('span', 'game-copy')
    copy.append(element('strong', '', game.title), element('span', 'muted', game.category + ' · ' + game.detail))
    button.append(symbol, copy)
    if (selected) button.append(element('span', 'selected', 'Выбрана'))
    button.onclick = () => command({ type: 'select', gameId: game.id })
    return button
  })
  byId('catalog').replaceChildren(...catalogButtons)
  if (focusedGame && editable) catalogButtons.find(button => button.dataset.game === focusedGame)?.focus({ preventScroll: true })
  byId('catalog-hint').textContent = host ? 'Выбор игры действует для всех в комнате.' : 'Игру выбирает ведущий.'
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
  byId('next').hidden = !host
  byId('next').disabled = !connected || pending
  byId('deep-link').hidden = !host || !state.gameId || !!state.launch
  byId('session-url').disabled = !editable
  byId('link-form').querySelector('button').disabled = !editable
  if (byId('session-url').dataset.selection !== String(state.selection)) {
    byId('session-url').value = state.sessionUrl ?? ''
    byId('session-url').dataset.selection = String(state.selection)
  }
  byId('launch').hidden = !state.launch
  if (state.launch) {
    byId('launch-label').textContent = 'Старт ' + state.launch.id.slice(0, 8).toUpperCase()
    byId('launch-title').textContent = games.find(game => game.id === state.launch.gameId).title
    byId('launch-description').textContent = state.sessionUrl
      ? 'У обоих игроков одна ссылка на партию.'
      : 'У обоих игроков одна страница каталога. Для общей партии может понадобиться приглашение внутри игры.'
    byId('open-game').href = launchUrl()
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

function nextStep(host, bothReady) {
  if (!connected) return 'Дождитесь восстановления связи.'
  if (state.launch) return 'Оба получили один запуск.'
  if (!state.gameId) return host ? 'Выберите игру.' : 'Дождитесь выбора игры.'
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
    case 'select': return 'Выбор · ' + games.find(game => game.id === detail.gameId).title + (detail.hasSession ? ' · есть ссылка партии' : '')
    case 'ready': return label + (detail.value ? ' готов' : ' снял готовность')
    case 'start': return 'Совместный старт · ' + detail.launchId.slice(0, 8).toUpperCase()
    case 'duplicate': return 'Повтор команды обработан без нового действия · ' + detail.type
    case 'next': return 'Возврат в комнату'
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
byId('next').onclick = () => command({ type: 'next' })
byId('link-form').onsubmit = event => {
  event.preventDefault()
  command({ type: 'select', gameId: state.gameId, sessionUrl: byId('session-url').value.trim() })
}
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
