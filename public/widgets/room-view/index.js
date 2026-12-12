import { byId, feedbackKey, inviteUrl } from '/shared/api/index.js'
import { iconPlus, iconUser, wrapIcon } from '/shared/ui/icons.js'
import { gameCoverIcon } from '/shared/ui/game-icons.js'
import { showArcade } from '/widgets/arcade/index.js'

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text) node.textContent = text
  return node
}

function nextStep(state, connected, host, chooser, bothReady, rejoined, me) {
  if (!connected) return 'Дождитесь восстановления связи.'
  if (state.launch && !state.round.finished && state.members.some(member => !member.connected)) {
    return state.round.sport || state.round.pausedAt != null
      ? 'Раунд на паузе. Продолжим, когда оба будут на связи.'
      : 'Друг потерял связь. Ждём возвращения в эту партию.'
  }
  if (state.picking) return state.card ? 'Оцените игру на карточке.' : 'Ждём друга.'
  if (state.series && state.round?.finished) return state.series.results.length === 5 ? 'Серия завершена.' : 'Ведущий открывает следующий этап.'
  if (state.launch) {
    return state.round.finished
      ? 'Два голоса за реванш сразу запускают новую партию.'
      : (state.round.pausedAt != null ? 'Раунд на паузе. Продолжим, когда оба будут на связи.' : 'Раунд идёт.')
  }
  if (state.members.length < 2) return 'Нажмите «Пригласить» и отправьте ссылку другу.'
  if (state.members.some(member => !member.connected)) return 'Ждём восстановления связи у игрока.'
  if (!state.gameId) return chooser ? 'Выберите игру.' : 'Дождитесь выбора игры.'
  if (bothReady) return host ? 'Оба готовы. Можно начинать.' : 'Оба готовы. Ведущий запустит игру.'
  if (me.ready) return 'Вы готовы. Ждём подтверждения друга.'
  if (rejoined && !me.ready) return 'Связь восстановлена. Нажмите «Готов» ещё раз, чтобы начать игру.'
  return 'Подтвердите готовность на обоих экранах.'
}

function statusClass(member) {
  if (!member) return 'is-wait'
  if (!member.connected) return 'is-lost'
  if (member.ready) return 'is-ready'
  return ''
}

function statusText(member) {
  if (!member) return 'Ждём друга'
  if (!member.connected) return 'Связь потеряна'
  if (member.ready) return 'Готов'
  return 'На связи'
}

function memberRow(member, role, me, { canInvite = false } = {}) {
  const isHost = role === 'host'
  const empty = !member
  const row = el('li', 'lobby-slot' + (empty ? ' empty' : ' filled'))
  row.dataset.status = statusClass(member) || 'online'
  const title = empty
    ? 'Открытый слот'
    : member.name
  let metaText
  let metaClass = 'slot-meta'
  if (empty) {
    metaText = 'Пригласить друга'
  } else {
    metaText = (member.id === me.id ? 'Вы · ' : '') + (isHost ? 'Ведущий · ' : '') + statusText(member)
    metaClass += ' member-status ' + statusClass(member)
  }
  const avatar = empty
    ? wrapIcon(iconPlus(64), 'slot-plus')
    : wrapIcon(iconUser(32), 'avatar' + (isHost ? ' host' : ''))
  const copy = el('div', 'slot-copy')
  copy.append(
    el('strong', '', title),
    el('span', metaClass, metaText),
  )
  if (empty) {
    const hit = el('button', 'slot-hit')
    hit.type = 'button'
    hit.disabled = !canInvite
    hit.setAttribute('aria-label', 'Пригласить друга — скопировать ссылку')
    hit.append(avatar, copy)
    hit.onclick = () => byId('invite')?.click()
    row.append(hit)
  } else {
    row.append(avatar, copy)
  }
  return row
}

function eventLabel(entry, games, members) {
  const label = members.find(m => m.role === entry.role)?.name || (entry.role === 'host' ? 'Ведущий' : 'Друг')
  const detail = entry.detail || {}
  switch (entry.name) {
    case 'connect': return label + ' подключился'
    case 'disconnect': return label + ' потерял связь'
    case 'reconnect': return label + ' вернулся · ' + detail.offlineMs + ' мс вне комнаты'
    case 'select': return label + ' выбрал · ' + (games.find(g => g.id === detail.gameId)?.title || detail.gameId)
    case 'sideChoice': return 'Ведущий выбрал цвет · ' + ({ 'host-white': 'белые', 'host-black': 'чёрные', random: 'случайно' }[detail.value] || detail.value)
    case 'symbolChoice': return 'Ведущий выбрал символ · ' + ({ 'host-x': 'X', 'host-o': 'O', random: 'случайно' }[detail.value] || detail.value)
    case 'ready': return label + (detail.value ? ' готов' : ' снял готовность')
    case 'start': return 'Совместный старт · ' + String(detail.launchId || '').slice(0, 8).toUpperCase()
    case 'leaveLobby': return detail.name + ' покинул лобби'
    case 'leaveGame': return label + ' вернул обоих в лобби'
    case 'finish': return 'Раунд завершён · счёт ' + detail.score
    case 'duplicate': return 'Повтор без нового действия · ' + detail.type
    case 'next': return 'Выбор передан · ' + (detail.chooser === 'guest' ? 'другу' : 'ведущему')
    case 'rematch': return 'Та же игра выбрана для нового раунда'
    default: return entry.name
  }
}

function boardInputs(sendBoard) {
  return {
    arcade: (wave, slot) => sendBoard('arcade', { wave, slot }),
    chess: (from, to, promotion) => sendBoard('chess', { from, to, promotion }),
    checkers: (from, to) => sendBoard('checkers', { from, to }),
    ticTacToe: cell => sendBoard('ticTacToe', { cell }),
    backgammonRoll: () => sendBoard('backgammonRoll', {}),
    backgammonMove: (from, to, die) => sendBoard('backgammonMove', { from, to, die }),
    uno: action => sendBoard('uno', action),
    seaBattle: action => sendBoard('seaBattle', action),
    carcassonne: action => sendBoard('carcassonne', action),
    billiards: (angle, power) => sendBoard('billiards', { angle, power }),
    cards: (index, revision) => sendBoard('cards', { index, revision }),
    tableSport: (x, y) => sendBoard('tableSport', { x, y }),
  }
}

function buildGameCard(game, onSelect) {
  const external = !!game.externalUrl
  const button = el(external ? 'a' : 'button', 'game')
  button.dataset.game = game.id
  if (external) {
    button.href = game.externalUrl
    button.target = '_blank'
    button.rel = 'noopener'
    button.setAttribute('aria-label', game.title + ' · открыть отдельную игру')
  } else {
    button.onclick = () => onSelect(game.id)
  }
  const cover = el('span', 'game-cover')
  cover.setAttribute('aria-hidden', 'true')
  const art = gameCoverIcon(game)
  if (art.tagName === 'IMG') art.loading = 'lazy'
  cover.append(art)
  const copy = el('span', 'game-copy')
  copy.append(
    el('strong', '', game.title),
    el('span', 'game-meta', game.category),
  )
  button.append(cover, copy)
  return button
}

function syncMembers(state, me, opts) {
  const list = byId('members')
  const next = ['host', 'guest'].map(role => {
    const member = state.members.find(m => m.role === role)
    return [
      role,
      member?.id || '', member?.name || '',
      member ? statusText(member) : 'Пригласить друга',
      member ? statusClass(member) : '',
      opts.canInvite && !member ? '1' : '0',
    ].join('\0')
  }).join('|')
  if (list.dataset.sync === next) return
  list.dataset.sync = next
  for (const [index, role] of ['host', 'guest'].entries()) {
    const row = memberRow(state.members.find(m => m.role === role), role, me, opts)
    const previous = list.children[index]
    if (!previous) {
      list.append(row)
      continue
    }
    if (previous.dataset.status !== row.dataset.status || previous.classList.contains('changed')) {
      row.classList.add('changed')
    }
    if (!previous.isEqualNode(row)) previous.replaceWith(row)
  }
}

function syncEvents(log, games, members) {
  const list = byId('events')
  const stamp = log.map(entry => entry.n).join(',')
  if (list.dataset.sync === stamp) return
  list.dataset.sync = stamp
  list.replaceChildren(...log.slice().reverse().map(entry => {
    const item = el('li', 'event')
    const time = new Date(entry.at).toLocaleTimeString('ru-RU')
    item.append(el('span', 'muted', time + ' · ' + entry.n), el('span', '', eventLabel(entry, games, members)))
    return item
  }))
}

function syncCatalog(visibleGames, { selectedId, locked, onSelect }) {
  const catalog = byId('catalog')
  const nextIds = visibleGames.map(game => game.id).join('\0')
  const sameList = catalog.dataset.ids === nextIds
  if (!sameList) {
    const focusedGame = document.activeElement?.dataset?.game
    catalog.replaceChildren(...visibleGames.map(game => buildGameCard(game, onSelect)))
    catalog.dataset.ids = nextIds
    if (focusedGame && !locked) {
      catalog.querySelector(`[data-game="${focusedGame}"]`)?.focus({ preventScroll: true })
    }
  }

  for (const button of catalog.children) {
    const id = button.dataset.game
    const game = visibleGames.find(item => item.id === id)
    if (!game || game.externalUrl) continue
    const selected = selectedId === id
    if (button.disabled !== !!locked) button.disabled = !!locked
    button.classList.toggle('is-locked', !!locked)
    button.classList.toggle('is-selected', selected)
    const pressed = String(selected)
    if (button.getAttribute('aria-pressed') !== pressed) {
      button.setAttribute('aria-pressed', pressed)
    }
  }
}

export function renderRoom(ctx) {
  const { state, session, games, connected, rejoined, pending, paused, lastStart, onSelect, sendBoard } = ctx
  if (!state) return

  const me = state.members.find(member => member.id === session.memberId)
  const host = me.role === 'host'
  const chooser = me.role === state.chooser
  const bothReady = state.members.length === 2 && state.members.every(m => m.connected && m.ready)
  const canChoose = connected && chooser && !state.launch && !state.series && !state.picking
  const query = (byId('lobby-search')?.value || '').trim().toLowerCase()
  const visibleGames = query
    ? games.filter(game =>
      [game.title, game.category, game.detail].join(' ').toLowerCase().includes(query))
    : games

  const current = state.launch || bothReady ? 3 : state.members.length < 2 ? 0 : !state.gameId ? 1 : 2
  document.querySelectorAll('.steps li').forEach((item, index) => {
    item.classList.toggle('done', index < current || !!state.launch)
    if (index === current) item.setAttribute('aria-current', 'step')
    else item.removeAttribute('aria-current')
  })
  byId('pick-game').hidden = !canChoose || !!state.gameId
  byId('no-games').hidden = visibleGames.length > 0
  byId('reset-search').hidden = !query
  syncCatalog(visibleGames, {
    selectedId: state.gameId,
    locked: !canChoose || pending,
    onSelect,
  })

  byId('side-choice-wrap').hidden = !['chess', 'checkers', 'backgammon'].includes(state.gameId) || !!state.launch
  byId('side-choice').value = state.sideChoice || 'random'
  byId('side-choice').disabled = !host || !connected || pending
  byId('symbol-choice-wrap').hidden = state.gameId !== 'tic-tac-toe' || !!state.launch
  byId('symbol-choice').value = state.symbolChoice || 'random'
  byId('symbol-choice').disabled = !host || !connected || pending

  byId('game-selection').hidden = !!state.launch || state.picking || !!state.series
  byId('catalog-hint').textContent = chooser ? 'Сейчас ваш ход выбрать игру.' : 'Следующую игру выбирает напарник.'
  const hint = nextStep(state, connected, host, chooser, bothReady, rejoined, me)
  if (byId('hint').textContent !== hint) byId('hint').textContent = hint
  byId('invite').hidden = !host
  byId('invite').disabled = !connected
  byId('invite-url').value = inviteUrl(session, state)
  byId('room-code').textContent = state.id.slice(0, 6).toUpperCase()
  byId('room-title').textContent = (games.find(g => g.id === state.gameId)?.title) || 'Ожидание выбора'
  syncMembers(state, me, { canInvite: host && connected })

  byId('ready').hidden = !!state.launch || !state.gameId
  byId('ready').disabled = !connected || pending || !state.gameId
  byId('ready').textContent = me.ready ? 'Снять готовность' : 'Готов'
  byId('start').hidden = !host || !!state.launch || !state.gameId
  byId('start').disabled = !connected || pending || !bothReady
  byId('next').hidden = !!state.series || !host || !state.round?.finished
  byId('next').textContent = state.chooser === 'host' ? 'Передать выбор другу' : 'Вернуть выбор ведущему'
  byId('next').disabled = !connected || pending
  byId('rematch').hidden = !!state.series || !state.round?.finished
  byId('rematch').textContent = state.votes.includes(me.role) ? 'Отменить голос · 1/2' : 'Реванш · ' + state.votes.length + '/2'
  byId('rematch').disabled = !connected || pending

  const launch = byId('launch')
  launch.hidden = !state.launch
  const launchId = state.launch?.id || ''
  if ((launch.dataset.round || '') !== launchId) {
    launch.dataset.round = launchId
    if (!launchId) {
      requestAnimationFrame(() => byId('room').scrollIntoView({ block: 'start' }))
    }
    if (launchId && !state.round.finished) {
      requestAnimationFrame(() => launch.scrollIntoView({ block: 'start' }))
    }
  }
  const away = state.members.find(m => !m.connected)
  const waiting = state.launch && !state.round.finished && away
  byId('to-game').hidden = !state.launch
  byId('leave-game').hidden = !state.launch
  byId('leave-game').disabled = !connected || pending
  byId('home-link').hidden = !!state.launch
  byId('leave-lobby').hidden = !!state.launch
  byId('leave-lobby').disabled = !connected || pending
  byId('match-players').textContent = state.members.map(m =>
    m.name + (m.id === me.id ? ' (вы)' : '')).join('  ·  ')
  byId('recovery').hidden = connected && !waiting
  byId('return-play').hidden = connected
  byId('recovery-text').textContent = connected && waiting
    ? 'Пауза. Ждём возвращения игрока ' + away.name
    : paused ? 'Связь отключена. Ваше место сохранено.' : 'Восстанавливаем соединение…'
  byId('return-play').textContent = state.launch && !state.round.finished ? 'Вернуться в игру' : 'Вернуться в лобби'
  showArcade(state, me.role, connected && !away && state.round?.pausedAt == null, boardInputs(sendBoard))

  if (state.launch) {
    const game = games.find(item => item.id === state.launch.gameId)
    const leaderboard = byId('game-leaderboard')
    leaderboard.href = '/leaderboard?game=' + encodeURIComponent(game.id)
    leaderboard.hidden = !state.round.finished
    byId('launch-label').textContent = 'Старт ' + state.launch.id.slice(0, 8).toUpperCase()
    byId('launch-title').textContent = game.title
    byId('launch-description').textContent = game.controls
    byId('feedback').hidden = !state.round.finished
    const voted = localStorage.getItem(feedbackKey(session.roomId)) === state.launch.id
    byId('feedback-controls').hidden = voted
    byId('feedback-saved').hidden = !voted
    byId('feedback-easy').disabled = !connected || pending
    byId('feedback-difficult').disabled = !connected || pending
  }

  byId('demo-controls').hidden = !state.demo
  byId('pause').textContent = paused ? 'Восстановить связь' : 'Имитировать потерю связи'
  byId('replay').disabled = !connected || pending || !lastStart
  syncEvents(state.log, games, state.members)
}
