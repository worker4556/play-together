import test from 'node:test'
import { newSeries, recordResult, spectatorState } from './party.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { performance } from 'node:perf_hooks'
import { advanceRound, createRound, playAction, playChessAction, playCheckersAction, playTicTacToeAction, rollBackgammonAction, playBackgammonAction, playUnoAction, playSeaBattleAction, playCarcassonneAction, roundSnapshot } from './arcade.mjs'
import { carcassonneLegalPlacements } from './carcassonne-engine.mjs'

async function startServer(t, pilotKey = '') {
  const server = spawn(process.execPath, ['server.mjs', '--demo'], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: '0', PILOT_KEY: pilotKey, LEADERBOARD_FILE: '' },
  })
  const controller = new AbortController()
  t.after(() => {
    controller.abort()
    server.kill()
  })
  const startup = await Promise.race([
    once(server.stdout, 'data').then(([chunk]) => chunk),
    once(server.stderr, 'data').then(([chunk]) => { throw new Error(chunk.toString()) }),
    once(server, 'exit').then(([code]) => { throw new Error('Сервер завершился с кодом ' + code) }),
  ])
  return { origin: startup.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0], signal: controller.signal }
}

test('командная ссылка открывает нужную комнату и аналитику', { timeout: 12000 }, async t => {
  const key = randomUUID()
  const { origin, signal } = await startServer(t, key)
  const load = (path, options = {}) => fetch(origin + path, { redirect: 'manual', signal, ...options })
  const health = await load('/healthz')
  assert.equal(health.status, 200)
  assert.deepEqual(await health.json(), { ok: true })
  assert.equal((await load('/api/analytics')).status, 403)
  assert.equal((await load('/team/' + randomUUID())).status, 403)
  const entry = await load('/team/' + key)
  assert.equal(entry.status, 303)
  assert.equal(entry.headers.get('location'), '/')
  const setCookie = entry.headers.get('set-cookie')
  assert.match(setCookie, /; HttpOnly; Secure; SameSite=Lax/)
  const headers = { 'Cookie': setCookie.split(';', 1)[0] }
  const created = await load('/api/rooms', { method: 'POST', headers })
  assert.equal(created.status, 201)
  const { roomId } = await created.json()
  const invited = await load('/team/' + key + '?room=' + roomId)
  assert.equal(invited.status, 303)
  assert.equal(invited.headers.get('location'), '/?room=' + roomId)
  assert.equal((await load('/team/' + key + '?room=//example.com')).headers.get('location'), '/')
  const report = await load('/api/analytics', { headers })
  assert.equal((await report.json()).funnel.created, 1)
})

test('два игрока проходят три игры, восстанавливают раунд и запускают повтор', { timeout: 85000 }, async t => {
  const { origin, signal } = await startServer(t)

  async function post(path, body = {}) {
    const response = await fetch(origin + path, {
      method: 'POST', body: JSON.stringify(body), signal,
    })
    return { status: response.status, data: await response.json() }
  }

  function endpoint(client, action) {
    return '/api/rooms/' + client.roomId + '/' + action + '?token=' + client.token
  }

  async function analytics() {
    const response = await fetch(origin + '/api/analytics', { signal })
    assert.equal(response.status, 200)
    return response.json()
  }

  async function subscribe(client, frames = false) {
    const abort = new AbortController()
    const response = await fetch(origin + endpoint(client, 'events') + (frames ? '&frames=1' : ''), {
      signal: AbortSignal.any([abort.signal, signal]),
    })
    assert.equal(response.status, 200)
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
    const queue = []
    let buffer = ''
    const pulse = setInterval(() => {
      fetch(origin + endpoint(client, 'pulse'), { method: 'POST', signal }).catch(() => {})
    }, 700)
    const close = () => {
      clearInterval(pulse)
      abort.abort()
    }
    t.after(close)
    return {
      close,
      silence() {
        clearInterval(pulse)
      },
      async until(predicate) {
        while (true) {
          for (const message of queue.splice(0)) {
            if (frames && message.startsWith('event: frame\n')) {
              const frame = JSON.parse(message.split('data: ')[1])
              assert.equal(frame.chat, undefined)
              if (predicate(frame)) return frame
            }
            if (message.startsWith('data: ')) {
              const state = JSON.parse(message.slice(6))
              if (predicate(state)) return state
            }
          }
          const read = await reader.read()
          assert.equal(read.done, false)
          buffer += read.value
          const messages = buffer.split('\n\n')
          buffer = messages.pop()
          queue.push(...messages)
        }
      },
    }
  }

  const empty = await analytics()
  assert.deepEqual(empty.funnel, { created: 0, guestConnected: 0, bothReady: 0, started: 0, bothPlayed: 0 })
  assert.equal(empty.medianFirstStartMs, null)
  assert.equal(empty.reliability.medianOfflineMs, null)
  const page = await fetch(origin + '/analytics', { signal })
  assert.match(await page.text(), /Воронка/)
  const chessRedirect = await fetch(origin + '/chess', { redirect: 'manual', signal })
  assert.equal(chessRedirect.status, 308)
  assert.equal(chessRedirect.headers.get('location'), '/chess/')
  const chessPage = await fetch(origin + '/chess/', { signal })
  assert.equal(chessPage.status, 200)
  assert.match(await chessPage.text(), /<h1>Шахматы<\/h1>/)

  assert.equal((await post('/api/rooms')).status, 201)
  const invitedRoom = (await post('/api/rooms')).data
  const invited = (await post('/api/rooms/' + invitedRoom.roomId + '/join')).data
  const waiting = await subscribe(invited)
  await waiting.until(s => s.members.find(m => m.role === 'guest')?.connected)

  const startRoom = await post('/api/rooms')
  assert.equal(startRoom.status, 201)
  const host = startRoom.data
  const joinKey = { requestId: randomUUID() }
  const join = await post('/api/rooms/' + host.roomId + '/join', joinKey)
  const retry = await post('/api/rooms/' + host.roomId + '/join', joinKey)
  assert.equal(retry.status, 200)
  assert.deepEqual(retry.data, join.data)
  assert.equal(join.status, 201)
  const guest = join.data
  assert.equal((await post('/api/rooms/' + host.roomId + '/join')).status, 409)
  const hostEvents = await subscribe(host)
  const guestEvents = await subscribe(guest)
  const send = (client, type, data = {}) => post(endpoint(client, 'command'), { id: randomUUID(), type, ...data })
  const bothConnected = s => s.members.length === 2 && s.members.every(m => m.connected)
  await hostEvents.until(bothConnected)
  assert.equal((await send(guest, 'chat', { text: 'Привет из лобби!', name: 'Подмена' })).status, 200)
  const lobbyChat = await hostEvents.until(s => s.chat.length === 1)
  assert.equal(lobbyChat.launch, null)
  const guestName = lobbyChat.members.find(member => member.role === 'guest').name
  assert.ok(guestName && guestName !== 'Подмена')
  assert.equal(lobbyChat.chat[0].name, guestName)
  const playMusic = { track: 'neon', playing: true, revision: 0 }
  assert.equal((await send(guest, 'music', playMusic)).status, 403)
  assert.equal((await send(host, 'music', playMusic)).status, 200)
  const playing = await guestEvents.until(s => s.music.revision === 1)
  assert.equal(playing.music.track, 'neon')
  assert.ok(playing.music.startedAt > 0)
  assert.equal((await send(host, 'music', playMusic)).status, 409)
  assert.equal((await send(host, 'music', { ...playMusic, playing: false, revision: 1 })).status, 200)
  const stopped = await guestEvents.until(s => s.music.revision === 2)
  assert.equal(stopped.music.startedAt, null)
  assert.ok(stopped.music.offset >= 0)
  assert.equal((await send(guest, 'select', { gameId: 'slash' })).status, 403)
  assert.equal((await send(host, 'select', { gameId: 'flight' })).status, 200)
  const firstSelection = await guestEvents.until(s => s.gameId === 'flight')
  assert.equal((await send(guest, 'ready', { value: true, selection: firstSelection.selection })).status, 200)
  assert.equal((await send(host, 'start')).status, 409)
  assert.equal((await send(host, 'select', { gameId: 'slash' })).status, 200)
  const selected = await guestEvents.until(s => s.gameId === 'slash')
  assert.equal(selected.members.some(m => m.ready), false)
  assert.equal((await send(guest, 'ready', { value: true, selection: firstSelection.selection })).status, 409)

  const lost = s => s.members.some(m => m.id === guest.memberId && !m.connected)
  const silenceStart = performance.now()
  guestEvents.silence()
  await hostEvents.until(lost)
  console.log('Потеря сигнала: статус изменился за ' + Math.round(performance.now() - silenceStart) + ' мс')
  guestEvents.close()
  const reconnectStart = performance.now()
  let restored = await subscribe(guest)
  const restoredState = await restored.until(bothConnected)
  console.log('Переподключение: снимок за ' + Math.round(performance.now() - reconnectStart) + ' мс')
  assert.equal(restoredState.members.find(m => m.role === 'guest').id, guest.memberId)
  assert.equal(restoredState.gameId, 'slash')
  assert.deepEqual(restoredState.music, stopped.music)
  assert.ok(restoredState.log.some(entry => entry.name === 'reconnect' && entry.detail.offlineMs >= 0))

  const readyData = { value: true, selection: restoredState.selection }
  const ready = await Promise.all([send(host, 'ready', readyData), send(guest, 'ready', readyData)])
  assert.deepEqual(ready.map(response => response.status), [200, 200])
  const command = { id: randomUUID(), type: 'start' }
  const starts = await Promise.all([post(endpoint(host, 'command'), command), post(endpoint(host, 'command'), command)])
  assert.deepEqual(starts.map(r => r.data.duplicate).sort(), [false, true])
  const [hostStart, guestStart] = await Promise.all([
    hostEvents.until(s => s.log.at(-1).name === 'duplicate'),
    restored.until(s => !!s.launch),
  ])
  assert.deepEqual(hostStart.launch, guestStart.launch)
  assert.equal((await send(host, 'chat', { text: '   ' })).status, 400)
  assert.equal((await send(host, 'chat', { text: ' Удачи! ' })).status, 200)
  const [hostChat, guestChat] = await Promise.all([
    hostEvents.until(s => s.chat.length === 2),
    restored.until(s => s.chat.length === 2),
  ])
  assert.deepEqual(hostChat.chat, guestChat.chat)
  assert.equal(guestChat.chat[0].text, 'Привет из лобби!')
  assert.equal(guestChat.chat[1].text, 'Удачи!')
  assert.equal(guestChat.chat[1].role, 'host')
  assert.equal(hostStart.log.filter(entry => entry.name === 'start').length, 1)
  assert.equal((await send(host, 'start')).status, 409)
  const firstVote = { launchId: hostStart.launch.id, vote: 'easy' }
  assert.equal((await send(host, 'feedback', firstVote)).status, 200)
  assert.equal((await send(host, 'feedback', { ...firstVote, vote: 'difficult' })).status, 409)
  assert.equal((await send(guest, 'feedback', { ...firstVote, vote: 'difficult' })).status, 200)
  assert.equal((await send(host, 'next')).status, 409)
  await new Promise(resolve => setTimeout(resolve, hostStart.round.startsAt - Date.now() + 1250))
  const slashTargets = hostStart.round.board.map(target => target.slot)
  const act = (client, snapshot, slot) => send(client, 'arcade', {
    launchId: snapshot.launch.id, wave: snapshot.round.wave, slot,
  })
  assert.equal((await act(host, hostStart, slashTargets[0])).data.accepted, true)
  assert.equal((await act(guest, guestStart, slashTargets[0])).data.accepted, false)
  assert.equal((await act(guest, guestStart, slashTargets[1])).data.accepted, true)
  const played = await restored.until(s => s.round.scores.host === 1 && s.round.scores.guest === 1)
  assert.equal(played.launch.id, hostStart.launch.id)
  restored.close()
  const paused = await hostEvents.until(s => s.round?.pausedAt !== null && s.round?.pausedAt !== undefined)
  assert.deepEqual(paused.round.scores, played.round.scores)
  assert.equal((await act(host, paused, slashTargets[0])).data.accepted, false)
  await new Promise(resolve => setTimeout(resolve, paused.round.waveMs))
  restored = await subscribe(guest)
  const resumed = await restored.until(s => s.round?.pausedAt === null && bothConnected(s))
  assert.equal(resumed.launch.id, played.launch.id)
  assert.equal(resumed.round.wave, paused.round.wave)
  assert.deepEqual(resumed.round.scores, paused.round.scores)
  assert.ok(resumed.round.endsAt >= paused.round.endsAt + paused.round.waveMs)
  const finished = await hostEvents.until(s => s.round.finished)
  assert.equal(finished.log.at(-1).name, 'finish')

  assert.equal((await send(host, 'next')).status, 200)
  const next = await restored.until(s => !s.launch)
  assert.equal(next.members.length, 2)
  assert.equal(next.chooser, 'guest')
  assert.equal(next.gameId, null)
  assert.equal(next.members.some(m => m.ready), false)
  assert.equal((await send(host, 'select', { gameId: 'pulse' })).status, 403)
  assert.equal((await send(guest, 'select', { gameId: 'pulse' })).status, 200)
  const nextGame = await restored.until(s => s.gameId === 'pulse')
  await Promise.all([host, guest].map(async client => {
    assert.equal((await send(client, 'ready', { value: true, selection: nextGame.selection })).status, 200)
  }))
  assert.equal((await send(host, 'start')).status, 200)
  const secondStart = await restored.until(s => !!s.launch)
  assert.notEqual(secondStart.launch.id, hostStart.launch.id)
  assert.deepEqual(secondStart.members.map(m => m.id), hostStart.members.map(m => m.id))
  assert.equal((await send(guest, 'feedback', firstVote)).status, 409)
  assert.equal((await send(guest, 'feedback', { launchId: secondStart.launch.id, vote: 'easy' })).status, 200)
  await new Promise(resolve => setTimeout(resolve, secondStart.round.startsAt - Date.now() + 100))
  const pulseTargets = secondStart.round.board.filter(target => target.value > 0)
  assert.equal((await act(host, secondStart, pulseTargets[0].slot)).data.accepted, true)
  assert.equal((await act(guest, secondStart, pulseTargets[1].slot)).data.accepted, true)
  await restored.until(s => s.round.scores.host > 0 && s.round.scores.guest > 0)
  await hostEvents.until(s => s.launch?.id === secondStart.launch.id && s.round.finished)

  assert.equal((await send(host, 'next')).status, 200)
  const lastChoice = await restored.until(s => !s.launch)
  assert.equal(lastChoice.chooser, 'host')
  assert.equal((await send(host, 'select', { gameId: 'flight' })).status, 200)
  const flightSelected = await restored.until(s => s.gameId === 'flight')
  await Promise.all([host, guest].map(async client => {
    assert.equal((await send(client, 'ready', { value: true, selection: flightSelected.selection })).status, 200)
  }))
  assert.equal((await send(host, 'start')).status, 200)
  const [hostFlight, guestFlight] = await Promise.all([
    hostEvents.until(s => s.launch?.gameId === 'flight'),
    restored.until(s => s.launch?.gameId === 'flight'),
  ])
  assert.equal(hostFlight.launch.id, guestFlight.launch.id)
  assert.deepEqual(guestFlight.members.map(m => m.id), hostStart.members.map(m => m.id))
  await new Promise(resolve => setTimeout(resolve, hostFlight.round.startsAt - Date.now() + 100))
  const freeLane = [0, 1, 2].find(lane => !hostFlight.round.board.includes(lane))
  assert.equal((await act(host, hostFlight, freeLane)).data.accepted, true)
  assert.equal((await act(guest, guestFlight, freeLane)).data.accepted, true)
  const bothScored = s => s.launch?.id === hostFlight.launch.id && s.round.scores.host === 1 && s.round.scores.guest === 1
  const [hostResult, guestResult] = await Promise.all([hostEvents.until(bothScored), restored.until(bothScored)])
  assert.deepEqual(hostResult.round.scores, guestResult.round.scores)
  await hostEvents.until(s => s.launch?.id === hostFlight.launch.id && s.round.finished)
  assert.equal((await send(guest, 'rematch')).status, 403)
  assert.equal((await send(host, 'rematch')).status, 200)
  const rematch = await restored.until(s => !s.launch && s.gameId === 'flight')
  assert.equal(rematch.chooser, flightSelected.chooser)
  assert.deepEqual(rematch.members.map(m => m.id), hostStart.members.map(m => m.id))
  assert.equal((await send(host, 'start')).status, 409)
  await Promise.all([host, guest].map(async client => {
    assert.equal((await send(client, 'ready', { value: true, selection: rematch.selection })).status, 200)
  }))
  assert.equal((await send(host, 'start')).status, 200)
  const retryRound = await restored.until(s => !!s.launch)
  assert.notEqual(retryRound.launch.id, hostFlight.launch.id)
  assert.equal(retryRound.launch.gameId, 'flight')
  assert.deepEqual(retryRound.round.scores, { host: 0, guest: 0 })

  const report = await analytics()
  const ranking = await fetch(origin + '/api/leaderboard?game=slash', { signal }).then(res => res.json())
  assert.equal(ranking.sessions, 1)
  assert.equal(ranking.completed, 1)
  assert.equal(ranking.ranking.length, 2)
  assert.ok(ranking.ranking.every(entry => entry.played === 1 && [0, 3].includes(entry.points)))
  assert.deepEqual(report.funnel, { created: 3, guestConnected: 2, bothReady: 1, started: 1, bothPlayed: 1 })
  assert.equal(report.demo, true)
  assert.equal(report.continuedRooms, 1)
  assert.ok(report.medianFirstStartMs >= 0)
  assert.equal(report.reliability.disconnects, 1)
  assert.equal(report.reliability.recovered, 1)
  assert.equal(report.reliability.ignoredRepeats, 1)
  assert.equal(report.reliability.medianOfflineMs, restoredState.log.find(entry => entry.name === 'reconnect').detail.offlineMs)
  assert.deepEqual(report.games.map(({ id, selectedRooms, starts, bothPlayed, easy, difficult }) =>
    [id, selectedRooms, starts, bothPlayed, easy, difficult]), [
    ['slash', 1, 1, 1, 1, 1],
    ['pulse', 1, 1, 1, 1, 0],
    ['flight', 1, 2, 1, 0, 0],
    ['chess', 0, 0, 0, 0, 0],
    ['checkers', 0, 0, 0, 0, 0],
    ['tic-tac-toe', 0, 0, 0, 0, 0],
    ['backgammon', 0, 0, 0, 0, 0],
    ['uno', 0, 0, 0, 0, 0],
    ['sea-battle', 0, 0, 0, 0, 0],
    ['carcassonne', 0, 0, 0, 0, 0],
    ['pyramid', 0, 0, 0, 0, 0],
    ['amerikanka', 0, 0, 0, 0, 0],
    ['pool', 0, 0, 0, 0, 0],
    ['nineball', 0, 0, 0, 0, 0],
    ['double-klondike', 0, 0, 0, 0, 0],
    ['spider-duel', 0, 0, 0, 0, 0],
    ['durak', 0, 0, 0, 0, 0],
    ['war', 0, 0, 0, 0, 0],
    ['crazy-eights', 0, 0, 0, 0, 0],
    ['gin', 0, 0, 0, 0, 0],
    ['blackjack', 0, 0, 0, 0, 0],
    ['air-hockey', 0, 0, 0, 0, 0],
    ['ping-pong', 0, 0, 0, 0, 0],
  ])

  for (const [gameId, type, value] of [['chess', 'sideChoice', 'host-white'], ['tic-tac-toe', 'symbolChoice', 'host-x']]) {
    const owner = (await post('/api/rooms')).data
    const friend = (await post('/api/rooms/' + owner.roomId + '/join')).data
    const ownerFeed = await subscribe(owner)
    const friendFeed = await subscribe(friend)
    await ownerFeed.until(bothConnected)
    await send(owner, 'select', { gameId })
    const { selection } = await friendFeed.until(s => s.gameId === gameId)
    assert.equal((await send(owner, type, { value, selection })).status, 200)
    assert.equal((await send(friend, 'ready', { value: true, selection })).status, 409)
    const updated = await friendFeed.until(s => s[type] === value)
    assert.equal(updated.selection, selection + 1)
    for (const client of [owner, friend]) {
      assert.equal((await send(client, 'ready', { value: true, selection: updated.selection })).status, 200)
    }
    assert.equal((await send(owner, 'start', { selection })).status, 409)
    assert.equal((await send(owner, 'start', { selection: updated.selection })).status, 200)
    ownerFeed.close()
    friendFeed.close()
  }

  for (const gameId of ['air-hockey', 'ping-pong']) {
    const sportHost = (await post('/api/rooms', { name: 'Лис' })).data
    const sportGuest = (await post('/api/rooms/' + sportHost.roomId + '/join', { name: 'Рысь' })).data
    const sportHostEvents = await subscribe(sportHost)
    const sportGuestEvents = await subscribe(sportGuest, true)
    await sportHostEvents.until(bothConnected)
    assert.equal((await send(sportHost, 'select', { gameId })).status, 200)
    const { selection } = await sportGuestEvents.until(s => s.gameId === gameId)
    for (const player of [sportHost, sportGuest]) {
      assert.equal((await send(player, 'ready', { value: true, selection })).status, 200)
    }
    assert.equal((await send(sportHost, 'start')).status, 200)
    const sport = await sportHostEvents.until(s => s.round?.kind === gameId)
    assert.equal((await send(sportGuest, 'tableSport', { launchId: sport.launch.id, x: .9, y: .2 })).status, 200)
    const moved = s => s.round?.sport?.ball.x > .5 && Math.abs(s.round.sport.paddles.guest.y - .2) < .001
    await Promise.all([sportHostEvents.until(moved), sportGuestEvents.until(moved)])
    sportGuestEvents.close()
    const frozen = await sportHostEvents.until(s => s.round?.pausedAt != null)
    assert.equal((await post(endpoint(sportGuest, 'pulse'))).status, 409)
    const blocked = await send(sportHost, 'tableSport', { launchId: sport.launch.id, x: .1, y: .6 })
    assert.equal(blocked.data.accepted, false)
    const returning = await subscribe(sportGuest, true)
    const live = await returning.until(s => s.members && bothConnected(s) && s.round?.pausedAt === null)
    assert.equal(live.launch.id, sport.launch.id)
    assert.deepEqual(live.round.scores, frozen.round.scores)
    assert.deepEqual(live.members.map(m => m.name), ['Лис', 'Рысь'])
    assert.equal((await send(sportGuest, 'tableSport', { launchId: sport.launch.id, x: .9, y: .75 })).data.accepted, true)
    const playing = s => Math.abs(s.round?.sport?.paddles.guest.y - .75) < .001
    await Promise.all([sportHostEvents.until(playing), returning.until(playing)])
    assert.equal((await send(sportGuest, 'leaveLobby')).status, 409)
    assert.equal((await send(sportGuest, 'leaveGame', { launchId: sport.launch.id })).status, 200)
    const lobby = await sportHostEvents.until(s => s.launch === null && s.gameId === null)
    assert.equal(lobby.round, null)
    assert.deepEqual(lobby.members.map(m => m.name), ['Лис', 'Рысь'])
    assert.ok(lobby.members.every(m => m.connected && !m.ready))
    assert.equal((await send(sportHost, 'select', { gameId: 'chess' })).status, 200)
    assert.equal((await send(sportGuest, 'leaveGame', { launchId: sport.launch.id })).status, 409)
    await returning.until(s => s.gameId === 'chess')
    const [leaver, staying, feed] = gameId === 'air-hockey'
      ? [sportHost, sportGuest, returning] : [sportGuest, sportHost, sportHostEvents]
    assert.equal((await send(leaver, 'leaveLobby')).status, 200)
    const alone = await feed.until(s => s.members?.length === 1 && s.members[0].id === staying.memberId)
    assert.equal(alone.members[0].role, 'host')
    assert.ok(alone.watchKey)
    assert.equal((await post(endpoint(leaver, 'pulse'))).status, 403)
    const joinPath = '/api/rooms/' + staying.roomId + '/join'
    const replacement = (await post(joinPath, { name: 'Ёж' })).data
    const replacementFeed = await subscribe(replacement)
    const pair = await feed.until(s => s.members?.length === 2 && s.members[1].name === 'Ёж' && bothConnected(s))
    assert.equal(pair.chooser, 'host')
    assert.equal((await send(replacement, 'leaveLobby')).status, 200)
    assert.equal((await send(staying, 'leaveLobby')).status, 200)
    assert.equal((await post(joinPath)).status, 404)
    replacementFeed.close()
    returning.close()
    sportHostEvents.close()
  }
})

test('шахматы синхронно принимают только ход нужного игрока', () => {
  const round = createRound('chess', Date.now())
  assert.equal(playChessAction(round, 'guest', 12, 28), false)
  assert.equal(playChessAction(round, 'host', 52, 36), true)
  assert.equal(round.chess.board[36], 'P')
  assert.equal(round.chess.turn, 'b')
  assert.equal(playChessAction(round, 'host', 51, 35), false)
  assert.equal(playChessAction(round, 'guest', 12, 28), true)
  assert.deepEqual(round.chess.history, ['e4', 'e5'])
})

test('шашки требуют взятие и продолжают серию одной шашкой', () => {
  const round = createRound('checkers', Date.now())
  round.checkers.board.fill(null)
  round.checkers.board[42] = 'w'
  round.checkers.board[35] = 'b'
  round.checkers.board[21] = 'b'
  assert.equal(playCheckersAction(round, 'guest', 42, 28), false)
  assert.equal(playCheckersAction(round, 'host', 42, 33), false)
  assert.equal(playCheckersAction(round, 'host', 42, 28), true)
  assert.equal(round.checkers.forced, 28)
  assert.equal(round.checkers.turn, 'w')
  assert.equal(playCheckersAction(round, 'host', 28, 14), true)
  assert.equal(round.checkers.board[14], 'w')
  assert.equal(round.checkers.turn, 'b')
})

test('крестики-нолики соблюдают очередь и определяют победу', () => {
  const round = createRound('tic-tac-toe', Date.now())
  assert.equal(playTicTacToeAction(round, 'guest', 0), false)
  assert.equal(playTicTacToeAction(round, 'host', 0), true)
  assert.equal(playTicTacToeAction(round, 'host', 1), false)
  assert.equal(playTicTacToeAction(round, 'guest', 3), true)
  assert.equal(playTicTacToeAction(round, 'host', 1), true)
  assert.equal(playTicTacToeAction(round, 'guest', 4), true)
  assert.equal(playTicTacToeAction(round, 'host', 2), true)
  assert.equal(round.finished, true)
  assert.equal(round.ticTacToe.winner, 'X')
  assert.deepEqual(round.ticTacToe.winLine, [0, 1, 2])
})

test('нарды проверяют бросок, удар и возвращение с бара', () => {
  const round=createRound('backgammon',Date.now())
  round.backgammon.points.fill(0)
  round.backgammon.points[10]=1
  round.backgammon.points[9]=-1
  assert.equal(rollBackgammonAction(round,'guest',[1,2]),false)
  assert.equal(rollBackgammonAction(round,'host',[1,2]),true)
  assert.equal(playBackgammonAction(round,'host',10,9,1),true)
  assert.equal(round.backgammon.bar.b,1)
  assert.equal(playBackgammonAction(round,'host',9,7,2),true)
  assert.equal(round.backgammon.turn,'b')
  assert.equal(rollBackgammonAction(round,'guest',[1,3]),true)
  assert.equal(playBackgammonAction(round,'guest','bar',0,1),true)
  assert.equal(round.backgammon.bar.b,0)
})

test('UNO скрывает руку соперника и оспаривает нелегальный Wild Draw Four', () => {
  const round=createRound('uno',Date.now())
  round.uno={deck:[0,1,2,3,4,5].map((id)=>({id:100+id,color:'yellow',value:String(id)})),discard:[{id:1,color:'red',value:'5'}],hands:{host:[{id:2,color:null,value:'wild4'},{id:3,color:'red',value:'7'}],guest:[{id:4,color:'blue',value:'2'}]},currentColor:'red',turn:'host',phase:'play',drawnCardId:null,pendingWild4:null,unoDeclared:{host:false,guest:false},history:[],status:'Ход ведущего',finished:false,winner:null,tentativeWinner:null}
  const guestView=roundSnapshot(round,'guest').uno
  assert.equal(guestView.hands,undefined)
  assert.equal(guestView.hand.length,1)
  assert.equal(guestView.opponentCount,2)
  assert.equal(playUnoAction(round,'host',{kind:'declare'}),true)
  assert.equal(playUnoAction(round,'host',{kind:'play',index:0,color:'blue'}),true)
  assert.equal(round.uno.phase,'wild4')
  assert.equal(playUnoAction(round,'guest',{kind:'play',index:0}),false)
  assert.equal(playUnoAction(round,'guest',{kind:'wild4',challenge:true}),true)
  assert.equal(round.uno.hands.host.length,5)
  assert.equal(round.uno.turn,'guest')
})

test('морской бой скрывает флот соперника и определяет победителя', () => {
  const round=createRound('sea-battle',Date.now())
  round.seaBattle.players.host={board:Array(100).fill(0),ships:[[99]],ready:false};round.seaBattle.players.host.board[99]=1
  round.seaBattle.players.guest={board:Array(100).fill(0),ships:[[0]],ready:false};round.seaBattle.players.guest.board[0]=1
  const hostView=roundSnapshot(round,'host').seaBattle
  assert.equal(hostView.enemyBoard[0],0)
  assert.equal(hostView.ownBoard[99],1)
  assert.equal(playSeaBattleAction(round,'host',{kind:'ready'}),true)
  assert.equal(playSeaBattleAction(round,'guest',{kind:'ready'}),true)
  assert.equal(round.seaBattle.phase,'battle')
  assert.equal(playSeaBattleAction(round,'guest',{kind:'fire',cell:99}),false)
  assert.equal(playSeaBattleAction(round,'host',{kind:'fire',cell:0}),true)
  assert.equal(round.finished,true)
  assert.equal(round.seaBattle.winner,'host')
})

test('Каркассон проверяет очередь и совпадение граней тайлов', () => {
  const round=createRound('carcassonne',Date.now())
  const snapshot=roundSnapshot(round,'host').carcassonne
  assert.equal(snapshot.deck,undefined)
  assert.equal(snapshot.deckCount,44)
  assert.equal(playCarcassonneAction(round,'guest',{kind:'rotate'}),false)
  round.carcassonne.currentTile={id:'test',name:'Прямая дорога',edges:['field','road','field','road'],center:'road'}
  const place=carcassonneLegalPlacements(round.carcassonne)[0]
  assert.ok(place)
  assert.equal(playCarcassonneAction(round,'host',{kind:'place',...place}),true)
  assert.equal(round.carcassonne.board.length,2)
  assert.equal(round.carcassonne.turn,'guest')
  assert.ok(round.scores.host>0)
})

test('полёт оценивает выбранный коридор для каждого игрока на границе волны', () => {
  const first = () => 0
  const round = createRound('flight', 100, first)
  assert.equal(playAction(round, 'host', 0, 1, round.startsAt - 1), false)
  assert.equal(playAction(round, 'host', 0, 1, round.startsAt), true)
  assert.equal(playAction(round, 'guest', 0, 0, round.startsAt), true)
  const boundary = round.waveEndsAt
  assert.equal(advanceRound(round, boundary, ['host', 'guest'], first), true)
  assert.deepEqual(round.scores, { host: 1, guest: 0 })
  assert.equal(playAction(round, 'host', 0, 1, boundary), false)
  assert.equal(playAction(round, 'guest', 1, 2, boundary), true)
  advanceRound(round, round.waveEndsAt, ['host'], first)
  assert.deepEqual(round.scores, { host: 1, guest: 0 })
})

test('серия учитывает каждый результат один раз, зрители не получают закрытые поля', () => {
  const series = newSeries()
  assert.equal(new Set(series.games).size, 5)
  const recap = { games: {}, results: { host: 0, guest: 0, draw: 0, 'team-loss': 0 } }
  const room = { series, recap }
  for (const kind of ['slash', 'flight', 'pulse', 'air-hockey', 'ping-pong']) {
    room.launch = { id: randomUUID(), gameId: kind }
    room.round = createRound(kind, Date.now())
    room.round.finished = true
    room.round.scores.host = 1
    recordResult(room)
    recordResult(room)
  }
  assert.equal(recap.lastSeries.host, 5)
  assert.equal(series.results.length, 5)
  for (const kind of ['sea-battle', 'uno', 'blackjack', 'spider-duel']) {
    room.round = createRound(kind, Date.now())
    assert.equal(spectatorState(room).round, null)
  }
})

test('обложки каталога и геймпады доступны в сборке', async t => {
  const { origin } = await startServer(t)
  const games = await (await fetch(origin + '/catalog.json')).json()
  assert.ok(games.length > 0)
  const theme = await fetch(origin + '/app/console.css')
  assert.equal(theme.status, 200)
  assert.match(theme.headers.get('content-type'), /^text\/css/)
  for (const route of ['/', '/analytics', '/leaderboard', '/chess/', '/checkers/', '/tic-tac-toe/']) {
    const html = await (await fetch(origin + route)).text()
    assert.ok(html.includes('/app/console.css') && html.includes('/app/brand-mark.svg'), route)
  }
  for (const path of ['/app/brand-mark.svg', '/app/wave.svg', '/app/duo.webp', ...games.flatMap(game => [
    game.cover, game.cover.replace('/covers/', '/covers/mobile/').replace(/\.[^.]+$/, '.webp'),
  ])]) {
    assert.ok(path)
    const res = await fetch(origin + path)
    assert.equal(res.status, 200, path)
    assert.match(res.headers.get('content-type'), /^image\//, path)
    assert.ok((await res.arrayBuffer()).byteLength > 0, path)
  }
})
