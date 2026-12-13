import { isIPv4 } from 'node:net'
import { newSeries, shuffled, recordResult, spectatorState } from './party.mjs'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { performance } from 'node:perf_hooks'
import { createLeaderboard, playerProfile } from './leaderboard.mjs'
import { aimTableSport } from './table-sports.mjs'
import { playCards } from './cards.mjs'
import { shoot } from './billiards.mjs'
import { analyticsSnapshot, createRoomAnalytics, recordFeedback, recordPlay, recordRoomEvent } from './analytics.mjs'
import { advanceRound, createRound, pauseRound, resumeRound, playAction, playChessAction, playCheckersAction, playTicTacToeAction, rollBackgammonAction, playBackgammonAction, playUnoAction, playSeaBattleAction, playCarcassonneAction, roundSnapshot } from './arcade.mjs'

const tracks = ['lofi', 'neon', 'orbit']
const assets = new Map([
  ...tracks.map(id => ['/music/' + id + '.mp3', ['audio/mpeg', 'public/music/' + id + '.mp3']]),
  ['/pages/room/music.js', ['text/javascript', 'public/pages/room/music.js']],
  ['/leaderboard', ['text/html', 'public/pages/leaderboard/index.html']],
  ['/pages/leaderboard/index.js', ['text/javascript', 'public/pages/leaderboard/index.js']],
  ['/pages/room/voice-relay.js', ['text/javascript', 'public/pages/room/voice-relay.js']],
  ['/pages/room/voice-capture.js', ['text/javascript', 'public/pages/room/voice-capture.js']],
  ['/pages/room/voice.js', ['text/javascript', 'public/pages/room/voice.js']],
  ['/pages/room/party.js', ['text/javascript', 'public/pages/room/party.js']],
  // FSD frontend
  ['/', ['text/html', 'public/pages/room/index.html']],
  ['/pages/room/index.js', ['text/javascript', 'public/pages/room/index.js']],
  ['/analytics', ['text/html', 'public/pages/analytics/index.html']],
  ['/pages/analytics/index.js', ['text/javascript', 'public/pages/analytics/index.js']],
  ['/widgets/room-view/index.js', ['text/javascript', 'public/widgets/room-view/index.js']],
  ['/widgets/arcade/index.js', ['text/javascript', 'public/widgets/arcade/index.js']],
  ['/shared/api/index.js', ['text/javascript', 'public/shared/api/index.js']],
  ['/shared/ui/icons.js', ['text/javascript', 'public/shared/ui/icons.js']],
  ['/shared/ui/game-icons.js', ['text/javascript', 'public/shared/ui/game-icons.js']],
  ['/app/styles.css', ['text/css', 'public/app/styles.css']],
  ['/app/duo.webp', ['image/webp', 'public/app/duo.webp']],
  ['/app/wave.svg', ['image/svg+xml', 'public/app/wave.svg']],
  ['/app/console.css', ['text/css', 'public/app/console.css']],
  ['/app/brand-mark.svg', ['image/svg+xml', 'public/app/brand-mark.svg']],
  ['/app/fonts/Gilroy-Regular.woff2', ['font/woff2', 'public/app/fonts/Gilroy-Regular.woff2']],
  ['/app/fonts/Gilroy-Medium.woff2', ['font/woff2', 'public/app/fonts/Gilroy-Medium.woff2']],
  ['/app/fonts/Gilroy-SemiBold.woff2', ['font/woff2', 'public/app/fonts/Gilroy-SemiBold.woff2']],
  ['/app/fonts/Gilroy-Bold.woff2', ['font/woff2', 'public/app/fonts/Gilroy-Bold.woff2']],
  ['/app/fonts/Gilroy-ExtraBold.woff2', ['font/woff2', 'public/app/fonts/Gilroy-ExtraBold.woff2']],
  ['/app/fonts/Gilroy-Regular.ttf', ['font/ttf', 'public/app/fonts/Gilroy-Regular.ttf']],
  ['/app/fonts/Gilroy-Medium.ttf', ['font/ttf', 'public/app/fonts/Gilroy-Medium.ttf']],
  ['/app/fonts/Gilroy-SemiBold.ttf', ['font/ttf', 'public/app/fonts/Gilroy-SemiBold.ttf']],
  ['/app/fonts/Gilroy-Bold.ttf', ['font/ttf', 'public/app/fonts/Gilroy-Bold.ttf']],
  ['/app/fonts/Gilroy-ExtraBold.ttf', ['font/ttf', 'public/app/fonts/Gilroy-ExtraBold.ttf']],
  // game engines
  ['/chess-engine.js', ['text/javascript', 'chess-engine.mjs']],
  ['/checkers-engine.js', ['text/javascript', 'checkers-engine.mjs']],
  ['/tic-tac-toe-engine.js', ['text/javascript', 'tic-tac-toe-engine.mjs']],
  ['/backgammon-engine.js', ['text/javascript', 'backgammon-engine.mjs']],
  ['/carcassonne-engine.js', ['text/javascript', 'carcassonne-engine.mjs']],
  // standalone board games
  ['/chess/', ['text/html', 'chess/index.html']],
  ['/chess/chess.js', ['text/javascript', 'chess/chess.js']],
  ['/chess/styles.css', ['text/css', 'chess/styles.css']],
  ['/chess/layout-fix.css', ['text/css', 'chess/layout-fix.css']],
  ['/checkers/', ['text/html', 'checkers/index.html']],
  ['/checkers/checkers.js', ['text/javascript', 'checkers/checkers.js']],
  ['/checkers/styles.css', ['text/css', 'checkers/styles.css']],
  ['/tic-tac-toe/', ['text/html', 'tic-tac-toe/index.html']],
  ['/tic-tac-toe/game.js', ['text/javascript', 'tic-tac-toe/game.js']],
  ['/tic-tac-toe/styles.css', ['text/css', 'tic-tac-toe/styles.css']],
  ['/catalog.json', ['application/json', 'catalog.json']],
].map(([url, [mime, file]]) => {
  const pathUrl = new URL(file, import.meta.url)
  return [url, { mime, pathUrl, cached: readFileSync(pathUrl) }]
}))
const demo = process.argv.includes('--demo')
function assetBody(entry) {
  return demo || !entry.cached ? readFileSync(entry.pathUrl) : entry.cached
}
const catalog = JSON.parse(assetBody(assets.get('/catalog.json')).toString('utf8'))
for (const { cover } of catalog) {
  if (!/^\/app\/covers\/[a-z0-9-]+\.(jpg|png)$/.test(cover)) continue
  const thumbnail = cover.replace('/covers/', '/covers/mobile/').replace(/\.[^.]+$/, '.webp')
  assets.set(thumbnail, { mime: 'image/webp', pathUrl: new URL('public' + thumbnail, import.meta.url) })
  assets.set(cover, {
    mime: cover.endsWith('.jpg') ? 'image/jpeg' : 'image/png',
    pathUrl: new URL('public' + cover, import.meta.url),
  })
}
const games = new Map(catalog.filter(game => !game.externalUrl).map(game => [game.id, game]))
const rooms = new Map()
const archived = new Map()
const leaderboard = createLeaderboard(process.env.LEADERBOARD_FILE ?? 'leaderboard.ndjson')
const pilotKey = process.env.PILOT_KEY
if (pilotKey && !/^[A-Za-z0-9_-]{32,}$/.test(pilotKey)) throw new Error('PILOT_KEY must be a URL-safe random key.')
const { LAN_IP, LAN_PORT } = process.env
const lanOrigin = !pilotKey && /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(LAN_IP) &&
  isIPv4(LAN_IP) && /^\d+$/.test(LAN_PORT) && +LAN_PORT > 0 && +LAN_PORT <= 65535
  ? 'http://' + LAN_IP + ':' + LAN_PORT : null
const pilotEntry = pilotKey ? '/team/' + pilotKey : null
const pilotCookie = pilotKey ? 'play_together_pilot=' + createHash('sha256').update(pilotKey).digest('hex') : null
const startedAt = new Date().toISOString()
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value)

class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(value))
}

async function readJson(req, allowEmpty = false) {
  let data = ''
  for await (const chunk of req) {
    data += chunk
    if (data.length > 8192) throw new RequestError(413, 'Команда слишком велика.')
  }
  if (allowEmpty && !data.trim()) return {}
  try {
    const parsed = JSON.parse(data)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
  } catch {}
  throw new RequestError(400, 'Некорректный запрос.')
}

function makeRoom() {
  return {
    music: { track: tracks[0], startedAt: null, offset: 0, revision: 0 },
    chat: [], votes: new Set(), watchers: new Set(), watchKey: randomUUID(), moves: 0,
    recap: { games: {}, results: { host: 0, guest: 0, draw: 0, 'team-win': 0, 'team-loss': 0 } },
    id: randomUUID(), gameId: null, chooser: 'host', members: new Map(),
    sideChoice: 'random',
    symbolChoice: 'random',
    version: 0, selection: 0, launch: null, round: null, log: [], commands: new Map(),
    analytics: createRoomAnalytics(performance.now()), roundPlayers: new Set(), feedback: new Set(),
  }
}

function addMember(room, role, identity) {
  const id = randomUUID()
  const token = randomUUID()
  room.members.set(token, { id, token, role, profile: playerProfile(identity), ready: false, stream: null, lostAt: null })
  return { roomId: room.id, token, memberId: id }
}

function publicState(room, viewer) {
  return {
    music: room.music,
    chat: room.chat, votes: [...room.votes], series: room.series, recap: room.recap,
    watchKey: viewer.role === 'host' ? room.watchKey : undefined, watching: room.watchers.size,
    match: room.match, picking: !!room.deck,
    card: room.deck?.[room.picks[viewer.role].length],
    progress: room.picks?.[viewer.role].length,
    id: room.id, version: room.version, selection: room.selection, gameId: room.gameId, chooser: room.chooser,
    members: [...room.members.values()].map(({ id, role, ready, stream, voice, profile }) => ({
      id, role, ready, voice, name: profile.name, connected: !!stream,
    })),
    launch: room.launch, round: roundSnapshot(room.round, viewer?.role), serverTime: Date.now(),
    sideChoice: room.sideChoice,
    symbolChoice: room.symbolChoice,
    log: room.log.slice(-30),
    demo, pilotEntry, lanOrigin,
  }
}

function broadcast(room, sportTick = false) {
  room.version += 1
  if (room.watchers.size) {
    const frame = 'data: ' + JSON.stringify(spectatorState(room)) + '\n\n'
    for (const watcher of room.watchers) {
      if (!watcher.writableNeedDrain) watcher.write(frame)
    }
  }
  const frame = sportTick && 'event: frame\ndata: ' + JSON.stringify({
    version: room.version, launchId: room.launch.id, round: roundSnapshot(room.round),
  }) + '\n\n'
  for (const player of room.members.values()) {
    const stream = player.stream
    if (!stream) continue
    if (frame && stream.frames) {
      // A newer position supersedes a queued tick. Always deliver lobby and finish events.
      if (!stream.res.writableNeedDrain) stream.res.write(frame)
    } else {
      stream.res.write('data: ' + JSON.stringify(publicState(room, player)) + '\n\n')
    }
  }
}

function event(room, name, member, detail) {
  if (name === 'start') leaderboard.start(room)
  if (name === 'finish') {
    recordResult(room)
    leaderboard.finish(room)
  }
  recordRoomEvent(room, name, member?.role, detail, performance.now())
  room.log.push({ n: room.version, at: new Date().toISOString(), name, role: member?.role, detail })
  if (room.log.length > 100) room.log.shift()
  broadcast(room)
}

function updateBoard(room, now) {
  const connectedRoles = [...room.members.values()].filter(player => player.stream).map(player => player.role)
  if (!advanceRound(room.round, now, connectedRoles)) return
  if (room.round.finished) {
    return event(room, 'finish', null, { score: room.round.scores.host + room.round.scores.guest })
  }
  broadcast(room, !!room.round.sport)
}

function scheduleRound(room, round) {
  if (!Number.isFinite(round.waveEndsAt)) return
  if (round.finished || round.pausedAt != null) return
  room.roundTimer = setTimeout(() => {
    if (room.round !== round) return
    updateBoard(room, Date.now())
    scheduleRound(room, round)
  }, Math.max(1, round.waveEndsAt - Date.now())).unref()
}

function disconnect(room, member, stream) {
  if (member.stream !== stream) return
  const now = Date.now()
  if (room.round && !room.round.finished) {
    updateBoard(room, now)
    if (pauseRound(room.round, now)) clearTimeout(room.roundTimer)
  }
  member.voiceRelay?.ws.close()
  member.voice = null
  room.votes.clear()
  member.stream = null
  member.ready = false
  member.lostAt = performance.now()
  event(room, 'disconnect', member)
  stream.res.end()
}

function connect(room, member, res, frames) {
  const previous = member.stream
  const stream = { res, frames, lastPulse: performance.now() }
  member.voiceRelay?.ws.close()
  member.voice = null
  member.stream = stream
  previous?.res.end('event: replaced\ndata: {}\n\n')
  res.on('close', () => disconnect(room, member, stream))
  if (previous) {
    broadcast(room)
    return
  }
  const offlineMs = member.lostAt === null ? null : Math.round(performance.now() - member.lostAt)
  member.lostAt = null
  if ([...room.members.values()].every(player => player.stream) && resumeRound(room.round, Date.now())) {
    scheduleRound(room, room.round)
  }
  event(room, offlineMs === null ? 'connect' : 'reconnect', member, offlineMs === null ? undefined : { offlineMs })
}

function choose(room, member, gameId) {
  room.gameId = gameId
  room.selection++
  room.sideChoice = room.symbolChoice = 'random'
  for (const player of room.members.values()) player.ready = false
  if (gameId) event(room, 'select', member, { gameId })
  else broadcast(room)
}

function leaveLobby(room, member) {
  if (room.launch) throw new RequestError(409, 'Сначала выйдите из игры.')
  const stream = member.stream
  member.stream = null
  member.voiceRelay?.ws.close()
  room.members.delete(member.token)
  room.guestEntry = null
  stream?.res.end('event: left\ndata: {}\n\n')
  const remaining = room.members.values().next().value
  if (!remaining) {
    rooms.delete(room.id)
    archived.set(room.id, { analytics: room.analytics })
    for (const watcher of room.watchers) watcher.end()
    return
  }

  // A new pair must not inherit chat, votes or results from the previous pair.
  const fresh = makeRoom()
  room.chat = []
  room.log = []
  room.recap = fresh.recap
  room.match = room.series = room.deck = room.picks = room.gameId = null
  room.votes.clear()
  room.moves = 0
  room.sideChoice = room.symbolChoice = 'random'
  room.analytics.pendingDisconnects.clear()
  if (remaining.lostAt !== null) room.analytics.pendingDisconnects.add('host')
  remaining.role = room.chooser = 'host'
  remaining.ready = false
  room.selection++
  event(room, 'leaveLobby', member, { name: member.profile.name })
}

function apply(room, member, data) {
  if (data.type === 'leaveLobby') return leaveLobby(room, member)
  if (data.type === 'music') {
    if (member.role !== 'host') throw new RequestError(403, 'Музыкой управляет ведущий.')
    if (!tracks.includes(data.track) || typeof data.playing !== 'boolean') {
      throw new RequestError(400, 'Выберите трек из списка.')
    }
    const music = room.music
    if (data.revision !== music.revision) throw new RequestError(409, 'Плеер уже обновился.')
    const now = Date.now()
    const elapsed = music.startedAt === null ? 0 : now - music.startedAt
    music.offset = data.track === music.track ? music.offset + elapsed : 0
    music.startedAt = data.playing ? now : null
    music.track = data.track
    music.revision++
    return broadcast(room)
  }
  if (data.type === 'vote') {
    if (!room.round?.finished || room.series || room.launch.id !== data.launchId ||
        ![...room.members.values()].every(player => player.stream)) {
      throw new RequestError(409, 'Для реванша нужны оба игрока и завершённая игра.')
    }
    if (data.value === true) room.votes.add(member.role)
    else room.votes.delete(member.role)
    if (room.votes.size < 2) return broadcast(room)
    const host = [...room.members.values()].find(player => player.role === 'host')
    room.launch = room.round = null
    room.selection++
    for (const player of room.members.values()) player.ready = true
    event(room, 'rematch', host)
    return apply(room, host, { type: 'start' })
  }
  if (data.type === 'advance') {
    if (member.role !== 'host' || !room.series || !room.round?.finished || data.launchId !== room.launch.id) {
      throw new RequestError(409, 'Этап недоступен.')
    }
    const next = room.series.games[room.series.results.length]
    room.launch = room.round = null
    if (!next) room.series = null
    return choose(room, member, next || null)
  }
  if (['party', 'pick', 'cancelMode'].includes(data.type)) {
    if (member.role !== 'host' || room.launch || data.selection !== room.selection) {
      throw new RequestError(409, 'Обновите выбор в лобби.')
    }
    if (data.type !== 'cancelMode' && (room.series || room.deck)) throw new RequestError(409, 'Режим уже выбран.')
    room.match = null
    room.series = data.type === 'party' ? newSeries() : null
    room.deck = data.type === 'pick' ? shuffled(games.keys()) : null
    room.picks = room.deck ? { host: [], guest: [] } : null
    return choose(room, member, room.series?.games[0] || null)
  }
  if (data.type === 'swipe') {
    const picks = room.picks?.[member.role]
    if (!room.deck || data.selection !== room.selection || !data.gameId ||
        room.deck[picks.length] !== data.gameId || typeof data.like !== 'boolean') {
      throw new RequestError(409, 'Карточка уже сменилась.')
    }
    picks.push(data.like)
    const { host, guest } = room.picks
    const index = picks.length - 1
    if (host[index] && guest[index]) {
      room.match = 'found'
      room.deck = room.picks = null
      return choose(room, member, data.gameId)
    }
    if (Math.min(host.length, guest.length) === room.deck.length) {
      room.match = 'empty'
      room.deck = room.picks = null
      return choose(room, member, null)
    }
    return broadcast(room)
  }
  if ((room.series || room.deck) && ['select', 'next', 'rematch'].includes(data.type)) {
    throw new RequestError(409, 'Сначала завершите текущий режим.')
  }
  if (data.type === 'voice') {
    if (data.call !== null && !validId(data.call)) throw new RequestError(400, 'Ошибка канала.')
    if (member.voice !== data.call) member.voiceRelay?.ws.close()
    member.voice = data.call
    broadcast(room)
    return
  }
  if (data.type === 'signal' || data.type === 'ping') {
    const peer = [...room.members.values()].find(player => player !== member)
    if (!peer?.stream) throw new RequestError(409, 'Друг вне сети.')
    let payload
    if (data.type === 'ping') {
      if (!['go', 'wait', 'nice'].includes(data.key)) throw new RequestError(400, 'Неизвестный сигнал.')
      if (Date.now() - (member.lastPing ?? 0) < 1200) throw new RequestError(429, 'Секунду…')
      member.lastPing = Date.now()
      payload = { key: data.key }
    } else {
      if (!member.voice || member.voice !== data.from || !peer.voice || peer.voice !== data.to) {
        throw new RequestError(409, 'Канал закрыт.')
      }
      if (typeof data.sdp !== 'string' || !/^m=audio /m.test(data.sdp) || /^m=(?!audio )/m.test(data.sdp)) {
        throw new RequestError(400, 'Ожидалось аудио.')
      }
      payload = { from: member.voice, to: peer.voice, sdp: data.sdp }
    }
    peer.stream.res.write('event: ' + data.type + '\ndata: ' + JSON.stringify(payload) + '\n\n')
    return
  }
  if (data.type === 'chat') {
    const text = typeof data.text === 'string' ? data.text.trim() : ''
    if (!text || text.length > 300) throw new RequestError(400, 'Введите сообщение от 1 до 300 символов.')
    const now = Date.now()
    if (now - (member.lastChatAt ?? 0) < 750) throw new RequestError(429, 'Подождите немного перед отправкой.')
    member.lastChatAt = now
    room.chat.push({ id: randomUUID(), role: member.role, name: member.profile.name, text, at: now })
    if (room.chat.length > 50) room.chat.shift()
    broadcast(room)
    return
  }
  if (data.type === 'leaveGame') {
    if (!room.launch || data.launchId !== room.launch.id) {
      throw new RequestError(409, 'Эта партия уже закрыта.')
    }
    clearTimeout(room.roundTimer)
    if (!room.round.finished) leaderboard.cancel(room)
    room.launch = room.round = room.series = room.match = null
    room.deck = room.picks = room.gameId = null
    room.votes.clear()
    room.chooser = 'host'
    room.sideChoice = room.symbolChoice = 'random'
    room.selection++
    for (const player of room.members.values()) player.ready = false
    return event(room, 'leaveGame', member)
  }
  if (data.launchId && room.round && !room.round.finished &&
      [...room.members.values()].some(player => !player.stream)) return { accepted: false }
  if (data.type === 'tableSport') {
    const accepted = !!member.stream && !!room.round && room.launch.id === data.launchId &&
      aimTableSport(room.round, member.role, data.x, data.y)
    if (accepted) recordPlay(room, member.role)
    return { accepted }
  }
  if (data.type === 'cards') {
    const round = room.round
    const accepted = !!round?.cards && room.launch.id === data.launchId &&
      playCards(round.cards, member.role, data.index, data.revision)
    if (accepted) {
      round.finished = round.cards.finished
      round.scores = round.cards.scores
      room.moves++
      recordPlay(room, member.role)
      if (round.finished) event(room, 'finish', null, { result: 'Карточная партия завершена' })
      else broadcast(room)
    }
    return { accepted }
  }
  if (data.type === 'billiards') {
    const accepted = !!room.round && room.launch.id === data.launchId &&
      shoot(room.round, member.role, data.angle, data.power)
    if (accepted) {
      recordPlay(room, member.role)
      if (room.round.finished) event(room, 'finish', null, { result: 'Партия в бильярд завершена' })
      else broadcast(room)
    }
    return { accepted }
  }
  if (data.type === 'feedback') {
    if (!room.launch || data.launchId !== room.launch.id) {
      throw new RequestError(409, 'Оценка относится к завершённому старту.')
    }
    if (data.vote !== 'easy' && data.vote !== 'difficult') {
      throw new RequestError(400, 'Выберите один из двух вариантов.')
    }
    if (room.feedback.has(member.role)) throw new RequestError(409, 'Ответ уже записан.')
    room.feedback.add(member.role)
    recordFeedback(room, data.vote)
    return
  }
  if (['next', 'start', 'rematch'].includes(data.type) && member.role !== 'host') {
    throw new RequestError(403, 'Это действие доступно ведущему.')
  }
  if (data.type === 'arcade') {
    if (!room.round || room.launch.id !== data.launchId) return { accepted: false }
    const now = Date.now()
    updateBoard(room, now)
    const accepted = playAction(room.round, member.role, data.wave, data.slot, now)
    if (accepted) {
      recordPlay(room, member.role)
      broadcast(room)
    }
    return { accepted }
  }
  if (data.type === 'chess') {
    if (!room.round || room.launch.id !== data.launchId) return { accepted: false }
    const accepted = playChessAction(room.round, member.role, data.from, data.to, data.promotion)
    if (accepted) {
      recordPlay(room, member.role)
      if (room.round.finished) event(room, 'finish', null, { score: 0, result: room.round.chess.status })
      else broadcast(room)
    }
    return { accepted }
  }
  if (data.type === 'checkers') {
    if (!room.round || room.launch.id !== data.launchId) return { accepted: false }
    const accepted = playCheckersAction(room.round, member.role, data.from, data.to)
    if (accepted) {
      recordPlay(room, member.role)
      if (room.round.finished) event(room, 'finish', null, { score: 0, result: room.round.checkers.status })
      else broadcast(room)
    }
    return { accepted }
  }
  if (data.type === 'ticTacToe') {
    if (!room.round || room.launch.id !== data.launchId) return { accepted: false }
    const accepted = playTicTacToeAction(room.round, member.role, data.cell)
    if (accepted) {
      recordPlay(room, member.role)
      if (room.round.finished) event(room, 'finish', null, { score: 0, result: room.round.ticTacToe.status })
      else broadcast(room)
    }
    return { accepted }
  }
  if (data.type === 'backgammonRoll') {
    if (!room.round || room.launch.id !== data.launchId) return { accepted: false }
    const accepted = rollBackgammonAction(room.round, member.role)
    if (accepted) broadcast(room)
    return { accepted }
  }
  if (data.type === 'backgammonMove') {
    if (!room.round || room.launch.id !== data.launchId) return { accepted: false }
    const accepted = playBackgammonAction(room.round, member.role, data.from, data.to, data.die)
    if (accepted) {
      recordPlay(room, member.role)
      if (room.round.finished) event(room, 'finish', null, { score: 0, result: room.round.backgammon.status })
      else broadcast(room)
    }
    return { accepted }
  }
  if (data.type === 'uno') {
    if (!room.round || room.launch.id !== data.launchId) return { accepted: false }
    const accepted = playUnoAction(room.round, member.role, data)
    if (accepted) {
      room.moves++
      if (data.kind === 'play') recordPlay(room, member.role)
      if (room.round.finished) event(room, 'finish', null, { score: 0, result: room.round.uno.status })
      else broadcast(room)
    }
    return { accepted }
  }
  if (data.type === 'seaBattle') {
    if (!room.round || room.launch.id !== data.launchId) return { accepted: false }
    const accepted = playSeaBattleAction(room.round, member.role, data)
    if (accepted) {
      room.moves++
      if (data.kind === 'fire') recordPlay(room, member.role)
      if (room.round.finished) event(room, 'finish', null, { score: 0, result: room.round.seaBattle.status })
      else broadcast(room)
    }
    return { accepted }
  }
  if (data.type === 'carcassonne') {
    if (!room.round || room.launch.id !== data.launchId) return { accepted: false }
    const accepted = playCarcassonneAction(room.round, member.role, data)
    if (accepted) {
      if (data.kind === 'place') recordPlay(room, member.role)
      if (room.round.finished) event(room, 'finish', null, { score: room.round.scores.host + room.round.scores.guest, result: room.round.carcassonne.status })
      else broadcast(room)
    }
    return { accepted }
  }
  if (['start', 'select', 'sideChoice', 'symbolChoice', 'next'].includes(data.type) &&
      data.selection !== undefined && data.selection !== room.selection) {
    throw new RequestError(409, 'Выбор изменился. Проверьте игру и настройки.')
  }
  if (data.type === 'sideChoice') {
    if (member.role !== 'host') throw new RequestError(403, 'Цвет выбирает ведущий.')
    if (!['chess', 'checkers', 'backgammon'].includes(room.gameId) || room.launch) throw new RequestError(409, 'Сначала выберите настольную игру.')
    if (!['host-white', 'host-black', 'random'].includes(data.value)) throw new RequestError(400, 'Неизвестный вариант цвета.')
    if (room.sideChoice === data.value) return
    room.sideChoice = data.value
    room.selection++
    for (const player of room.members.values()) player.ready = false
    event(room, 'sideChoice', member, { value: data.value })
    return
  }
  if (data.type === 'symbolChoice') {
    if (member.role !== 'host') throw new RequestError(403, 'Символ выбирает ведущий.')
    if (room.gameId !== 'tic-tac-toe' || room.launch) throw new RequestError(409, 'Сначала выберите крестики-нолики.')
    if (!['host-x', 'host-o', 'random'].includes(data.value)) throw new RequestError(400, 'Неизвестный символ.')
    if (room.symbolChoice === data.value) return
    room.symbolChoice = data.value
    room.selection++
    for (const player of room.members.values()) player.ready = false
    event(room, 'symbolChoice', member, { value: data.value })
    return
  }
  if (['next', 'rematch'].includes(data.type) && room.round?.finished) {
    room.launch = null
    room.round = null
    room.selection += 1
    for (const player of room.members.values()) player.ready = false
    room.votes.clear()
    room.match = null
    if (data.type === 'next') {
      room.gameId = null
      room.chooser = room.chooser === 'host' ? 'guest' : 'host'
      event(room, 'next', member, { chooser: room.chooser })
    } else {
      event(room, 'rematch', member)
    }
    return
  }
  if (room.launch) throw new RequestError(409, 'Сессия уже началась. Сначала вернитесь в комнату.')
  if (data.type === 'select') {
    if (member.role !== room.chooser) throw new RequestError(403, 'Сейчас игру выбирает другой игрок.')
    const game = games.get(data.gameId)
    if (!game) throw new RequestError(400, 'Выберите игру из каталога.')
    if (room.gameId === game.id) return
    room.match = null
    room.gameId = game.id
    if (!['chess', 'checkers', 'backgammon'].includes(game.id)) room.sideChoice = 'random'
    if (game.id !== 'tic-tac-toe') room.symbolChoice = 'random'
    room.selection += 1
    for (const player of room.members.values()) player.ready = false
    event(room, 'select', member, { gameId: game.id })
    return
  }
  if (data.type === 'ready' && typeof data.value === 'boolean') {
    if (!room.gameId || data.selection !== room.selection) {
      throw new RequestError(409, 'Состояние комнаты изменилось. Проверьте игру и подтвердите готовность ещё раз.')
    }
    if (member.ready === data.value) return
    member.ready = data.value
    event(room, 'ready', member, { value: data.value })
    return
  }
  if (data.type === 'start') {
    if (room.members.size !== 2 || !room.gameId ||
        [...room.members.values()].some(player => !player.stream || !player.ready)) {
      throw new RequestError(409, 'Для старта оба игрока должны быть подключены и готовы.')
    }
    const id = randomUUID()
    room.votes.clear()
    room.moves = 0
    room.launch = { id, gameId: room.gameId, at: new Date().toISOString() }
    room.round = createRound(room.gameId, Date.now())
    if (room.gameId === 'blackjack') {
      room.round.cards.turn = room.chooser
      room.round.cards.dealer = room.chooser === 'host' ? 'guest' : 'host'
    }
    if (['chess', 'checkers', 'backgammon'].includes(room.gameId)) {
      const white = room.sideChoice === 'random'
        ? (Math.random() < 0.5 ? 'host' : 'guest')
        : (room.sideChoice === 'host-white' ? 'host' : 'guest')
      room.round.colors = { white, black: white === 'host' ? 'guest' : 'host' }
    }
    if (room.gameId === 'tic-tac-toe') {
      const x = room.symbolChoice === 'random'
        ? (Math.random() < 0.5 ? 'host' : 'guest')
        : (room.symbolChoice === 'host-x' ? 'host' : 'guest')
      room.round.symbols = { X: x, O: x === 'host' ? 'guest' : 'host' }
    }
    room.roundPlayers.clear()
    room.feedback.clear()
    event(room, 'start', member, { gameId: room.gameId, launchId: id })
    scheduleRound(room, room.round)
    return
  }
  throw new RequestError(400, 'Неизвестная команда.')
}

setInterval(() => {
  for (const room of rooms.values()) {
    for (const watcher of room.watchers) {
      if (!watcher.writableNeedDrain) watcher.write(': heartbeat\n\n')
    }
    for (const member of room.members.values()) {
      const stream = member.stream
      if (!stream) continue
      if (performance.now() - stream.lastPulse > 3600) disconnect(room, member, stream)
      else stream.res.write(': heartbeat\n\n')
    }
  }
}, 800).unref()

const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  try {
    const url = new URL(req.url, 'http://localhost')
    const path = url.pathname
    const method = req.method
    if (method === 'GET' && path === '/healthz') return json(res, 200, { ok: true })
    if (pilotEntry && method === 'GET' && path === pilotEntry) {
      const roomId = url.searchParams.get('room')
      const target = validId(roomId) ? '/?room=' + roomId : '/'
      res.writeHead(303, {
        'Location': target,
        'Set-Cookie': pilotCookie + '; Path=/; HttpOnly; Secure; SameSite=Lax',
      })
      return res.end()
    }
    if (pilotCookie && !req.headers.cookie?.split(';').some(cookie => cookie.trim() === pilotCookie)) {
      if (method !== 'GET' || path.startsWith('/api/')) {
        throw new RequestError(403, 'Откройте ссылку командного пилота.')
      }
      res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' })
      return res.end('<!doctype html><html lang="ru"><meta charset="utf-8"><title>Играем вместе</title><p>Откройте ссылку командного пилота или приглашение в комнату.</p>')
    }
    if (method === 'GET' && path === '/api/analytics') {
      return json(res, 200, analyticsSnapshot(new Map([...archived, ...rooms]), catalog, demo, startedAt))
    }
    if (method === 'GET' && path === '/chess') {
      res.writeHead(308, { Location: '/chess/' })
      return res.end()
    }
    if (method === 'GET' && path === '/checkers') {
      res.writeHead(308, { Location: '/checkers/' })
      return res.end()
    }
    if (method === 'GET' && path === '/tic-tac-toe') {
      res.writeHead(308, { Location: '/tic-tac-toe/' })
      return res.end()
    }
    if (method === 'GET' && path === '/api/leaderboard') {
      const game = url.searchParams.get('game')
      if (game && !games.has(game)) throw new RequestError(400, 'Неизвестная игра.')
      return json(res, 200, leaderboard.snapshot(catalog, game))
    }
    if (method === 'POST' && path === '/api/rooms') {
      const identity = await readJson(req, true)
      if (pilotEntry && rooms.size >= 100) throw new RequestError(429, 'Пилот достиг лимита комнат.')
      const room = makeRoom()
      rooms.set(room.id, room)
      return json(res, 201, addMember(room, 'host', identity))
    }
    const route = path.match(/^\/api\/rooms\/([a-f0-9-]{36})\/(join|events|pulse|command|watch)$/)
    if (route) {
      const [, id, action] = route
      const room = rooms.get(id)
      if (!room) throw new RequestError(404, 'Комната закрыта или сервер был перезапущен.')
      if (action === 'watch' && method === 'GET') {
        if (url.searchParams.get('key') !== room.watchKey) throw new RequestError(403, 'Ссылка недействительна.')
        if (room.watchers.size >= 8) throw new RequestError(429, 'Все зрительские места заняты.')
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' })
        room.watchers.add(res)
        res.on('close', () => {
          room.watchers.delete(res)
          broadcast(room)
        })
        return broadcast(room)
      }
      if (action === 'join' && method === 'POST') {
        const identity = await readJson(req, true)
        if (rooms.get(id) !== room) throw new RequestError(404, 'Комната закрыта.')
        if (room.guestEntry && identity.requestId === room.guestEntry.requestId) {
          return json(res, 200, room.guestEntry.session)
        }
        if (room.members.size === 2) throw new RequestError(409, 'В этой комнате уже два игрока.')
        const session = addMember(room, 'guest', identity)
        if (validId(identity.requestId)) room.guestEntry = { requestId: identity.requestId, session }
        return json(res, 201, session)
      }
      const member = room.members.get(url.searchParams.get('token'))
      if (!member) throw new RequestError(403, 'Гостевой доступ к комнате недействителен.')
      if (action === 'events' && method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' })
        res.write('retry: 500\n\n')
        return connect(room, member, res, url.searchParams.get('frames') === '1')
      }
      if (action === 'pulse' && method === 'POST') {
        if (!member.stream) throw new RequestError(409, 'Подключитесь снова.')
        member.stream.lastPulse = performance.now()
        res.writeHead(204)
        return res.end()
      }
      if (action === 'command' && method === 'POST') {
        const data = await readJson(req)
        if (!validId(data.id)) throw new RequestError(400, 'Нужен идентификатор команды.')
        const key = member.id + ':' + data.id
        if (room.commands.has(key)) {
          event(room, 'duplicate', member, { type: room.commands.get(key) })
          return json(res, 200, { duplicate: true })
        }
        if (!member.stream) throw new RequestError(409, 'Сначала восстановите соединение.')
        const result = apply(room, member, data)
        if (data.type === 'arcade' || data.type === 'tableSport') {
          if (result.accepted) room.commands.set(key, data.type)
          return json(res, 200, result)
        }
        room.commands.set(key, data.type)
        return json(res, 200, { duplicate: false })
      }
    }
    if ((method === 'GET' || method === 'HEAD') && assets.has(path)) {
      const entry = assets.get(path)
      const body = assetBody(entry)
      const data = pilotCookie && path === '/'
        ? Buffer.from(body.toString().replace('<head>', '<head><meta name="pilot" content="https">'))
        : body
      const type = entry.mime.startsWith('text/') || entry.mime.includes('javascript') || entry.mime.includes('json')
        ? entry.mime + '; charset=utf-8'
        : entry.mime
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': data.byteLength,
        'Cache-Control': entry.mime.startsWith('image/') ? 'private, max-age=300' : 'no-store',
      })
      return res.end(method === 'HEAD' ? undefined : data)
    }
    throw new RequestError(404, 'Страница не найдена.')
  } catch (error) {
    if (res.headersSent || res.destroyed) return res.end()
    if (error instanceof RequestError) return json(res, error.status, { error: error.message })
    console.error(error)
    json(res, 500, { error: 'Сервер не смог выполнить действие.' })
  }
})

const port = Number(process.env.PORT ?? 4178)
const { WebSocketServer } = await import('ws')
// Voice fallback uses the same room permissions and origin as the game.
const sockets = new WebSocketServer({ noServer: true, maxPayload: 1280 })
server.on('upgrade', (req, socket, head) => {
  const deny = () => socket.destroy()
  const origin = req.headers.origin
  const loopback = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(req.headers.host)
  if (origin !== 'https://' + req.headers.host &&
      (pilotCookie || !loopback || origin !== 'http://' + req.headers.host)) return deny()
  if (pilotCookie && !req.headers.cookie?.split(';').some(value => value.trim() === pilotCookie)) return deny()

  const url = new URL(req.url, 'http://localhost')
  const match = url.pathname.match(/^\/api\/rooms\/([a-f0-9-]{36})\/(events|watch|voice-relay)$/)
  const room = match && rooms.get(match[1])
  if (!room) return deny()
  const member = room.members.get(url.searchParams.get('token'))
  if (match[2] === 'voice-relay') {
    const call = url.searchParams.get('call')
    if (!member?.stream || !member.voice || member.voice !== call) return deny()
    return sockets.handleUpgrade(req, socket, head, ws => bindVoiceRelay(room, member, call, ws))
  }
  if (!pilotCookie) return deny()
  const watching = match[2] === 'watch'
  if (watching ? url.searchParams.get('key') !== room.watchKey || room.watchers.size >= 8 : !member) return deny()
  sockets.handleUpgrade(req, socket, head, ws => {
    ws.on('error', () => ws.terminate())
    const output = {
      on: (name, fn) => ws.on(name, fn),
      get writableNeedDrain() { return ws.bufferedAmount > 65536 },
      write(payload) { if (ws.readyState === ws.OPEN) ws.send(payload) },
      end(payload) { if (payload) this.write(payload); ws.close() },
    }
    if (!watching) return connect(room, member, output, true)
    room.watchers.add(output)
    ws.on('close', () => { room.watchers.delete(output); broadcast(room) })
    broadcast(room)
  })
})

function bindVoiceRelay(room, member, call, ws) {
  member.voiceRelay?.ws.close()
  const relay = member.voiceRelay = { ws, requested: false, active: false }
  const partner = () => [...room.members.values()].find(player => player !== member)?.voiceRelay
  function notifyPair() {
    const other = partner()
    if (other?.ws.readyState !== ws.OPEN || !(relay.requested || other.requested)) return
    for (const item of [relay, other]) {
      if (!item.active) item.ws.send('active')
      item.active = true
    }
  }
  ws.on('error', () => ws.terminate())
  ws.on('close', () => {
    if (member.voiceRelay === relay) member.voiceRelay = null
  })
  let credits = 12
  let lastPacket = performance.now()
  ws.on('message', (data, binary) => {
    if (member.voiceRelay !== relay || member.voice !== call || !member.stream) return ws.close()
    if (!binary) {
      if (data.toString() === 'activate' && !relay.requested) {
        relay.requested = true
        notifyPair()
      }
      return
    }
    const other = partner()
    if (!relay.active || data.length !== 1280 || !other?.active ||
        other.ws.readyState !== ws.OPEN || other.ws.bufferedAmount > 8192) return
    const now = performance.now()
    credits = Math.min(12, credits + (now - lastPacket) * .032)
    lastPacket = now
    if (credits < 1) return
    credits--
    other.ws.send(data, { binary: true })
  })
  notifyPair()
}

const host = process.env.HOST || '127.0.0.1'
server.listen(port, host, () => {
  const address = host.includes(':') ? '[' + host + ']' : host
  console.log('Играем вместе · http://' + address + ':' + server.address().port + (demo ? ' · режим проверки' : ''))
})
