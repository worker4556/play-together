import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { performance } from 'node:perf_hooks'

async function startServer(t, pilotKey = '') {
  const server = spawn(process.execPath, ['server.mjs', '--demo'], {
    env: { ...process.env, PORT: '0', PILOT_KEY: pilotKey },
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

test('двое, смена игр, потеря связи, общий запуск и повтор команды', { timeout: 20000 }, async t => {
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

  async function subscribe(client) {
    const abort = new AbortController()
    const response = await fetch(origin + endpoint(client, 'events'), {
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
      async until(predicate) {
        while (true) {
          for (const message of queue.splice(0)) {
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
  assert.deepEqual(empty.funnel, { created: 0, guestConnected: 0, bothReady: 0, started: 0, bothOpened: 0 })
  assert.equal(empty.medianFirstStartMs, null)
  assert.equal(empty.reliability.medianOfflineMs, null)
  const page = await fetch(origin + '/analytics', { signal })
  assert.match(await page.text(), /От комнаты до игры/)

  assert.equal((await post('/api/rooms')).status, 201)
  const invitedRoom = (await post('/api/rooms')).data
  const invited = (await post('/api/rooms/' + invitedRoom.roomId + '/join')).data
  const waiting = await subscribe(invited)
  await waiting.until(s => s.members.find(m => m.role === 'guest')?.connected)

  const startRoom = await post('/api/rooms')
  assert.equal(startRoom.status, 201)
  const host = startRoom.data
  const join = await post('/api/rooms/' + host.roomId + '/join')
  assert.equal(join.status, 201)
  const guest = join.data
  assert.equal((await post('/api/rooms/' + host.roomId + '/join')).status, 409)
  const hostEvents = await subscribe(host)
  const guestEvents = await subscribe(guest)
  const send = (client, type, data = {}) => post(endpoint(client, 'command'), { id: randomUUID(), type, ...data })
  const bothConnected = s => s.members.length === 2 && s.members.every(m => m.connected)
  await hostEvents.until(bothConnected)
  assert.equal((await send(guest, 'select', { gameId: 'chess' })).status, 403)
  assert.equal((await send(host, 'select', { gameId: 'obby' })).status, 200)
  const firstSelection = await guestEvents.until(s => s.gameId === 'obby')
  assert.equal((await send(guest, 'ready', { value: true, selection: firstSelection.selection })).status, 200)
  assert.equal((await send(host, 'start')).status, 409)
  const chessSession = 'https://yandex.ru/games/app/shakhmaty-2d-igra-s-druziami-594807?test_session=example'
  assert.equal((await send(host, 'select', { gameId: 'chess', sessionUrl: 'https://invalid.example/' })).status, 400)
  assert.equal((await send(host, 'select', { gameId: 'chess', sessionUrl: chessSession })).status, 200)
  const selected = await guestEvents.until(s => s.gameId === 'chess')
  assert.equal(selected.members.some(m => m.ready), false)
  assert.equal((await send(guest, 'ready', { value: true, selection: firstSelection.selection })).status, 409)

  const lost = s => s.members.some(m => m.id === guest.memberId && !m.connected)
  guestEvents.close()
  await hostEvents.until(lost)
  const reconnectStart = performance.now()
  const restored = await subscribe(guest)
  const restoredState = await restored.until(bothConnected)
  console.log('Переподключение: снимок за ' + Math.round(performance.now() - reconnectStart) + ' мс')
  assert.equal(restoredState.members.find(m => m.role === 'guest').id, guest.memberId)
  assert.equal(restoredState.gameId, 'chess')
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
  assert.equal(hostStart.log.filter(entry => entry.name === 'start').length, 1)
  assert.equal((await send(host, 'start')).status, 409)
  const firstVote = { launchId: hostStart.launch.id, vote: 'easy' }
  assert.equal((await send(host, 'feedback', firstVote)).status, 200)
  assert.equal((await send(host, 'feedback', { ...firstVote, vote: 'difficult' })).status, 409)
  assert.equal((await send(guest, 'feedback', { ...firstVote, vote: 'difficult' })).status, 200)
  for (const client of [host, guest]) {
    const response = await fetch(origin + endpoint(client, 'launch') + '&id=' + hostStart.launch.id, { redirect: 'manual' })
    assert.equal(response.status, 303)
    assert.equal(response.headers.get('location'), chessSession)
    await response.body.cancel()
  }
  const repeatedOpen = await fetch(origin + endpoint(guest, 'launch') + '&id=' + hostStart.launch.id, { redirect: 'manual' })
  assert.equal(repeatedOpen.status, 303)
  await repeatedOpen.body.cancel()
  assert.equal((await send(host, 'next')).status, 200)
  const next = await restored.until(s => !s.launch)
  assert.equal(next.members.length, 2)
  assert.equal(next.members.some(m => m.ready), false)
  assert.equal((await send(host, 'select', { gameId: 'tag' })).status, 200)
  const nextGame = await restored.until(s => s.gameId === 'tag')
  await Promise.all([host, guest].map(async client => {
    assert.equal((await send(client, 'ready', { value: true, selection: nextGame.selection })).status, 200)
  }))
  assert.equal((await send(host, 'start')).status, 200)
  const secondStart = await restored.until(s => !!s.launch)
  assert.notEqual(secondStart.launch.id, hostStart.launch.id)
  assert.deepEqual(secondStart.members.map(m => m.id), hostStart.members.map(m => m.id))
  assert.equal((await send(guest, 'feedback', firstVote)).status, 409)
  assert.equal((await send(guest, 'feedback', { launchId: secondStart.launch.id, vote: 'easy' })).status, 200)
  for (const client of [host, guest]) {
    const response = await fetch(origin + endpoint(client, 'launch') + '&id=' + secondStart.launch.id, { redirect: 'manual' })
    assert.equal(response.status, 303)
    assert.equal(response.headers.get('location'), 'https://yandex.ru/games/app/dogonialki-onlain-bomba-3d-484846')
    await response.body.cancel()
  }

  const report = await analytics()
  assert.deepEqual(report.funnel, { created: 3, guestConnected: 2, bothReady: 1, started: 1, bothOpened: 1 })
  assert.equal(report.demo, true)
  assert.ok(report.medianFirstStartMs >= 0)
  assert.equal(report.reliability.disconnects, 1)
  assert.equal(report.reliability.recovered, 1)
  assert.equal(report.reliability.ignoredRepeats, 1)
  assert.equal(report.reliability.medianOfflineMs, restoredState.log.find(entry => entry.name === 'reconnect').detail.offlineMs)
  assert.deepEqual(report.games.map(({ id, selectedRooms, starts, withSessionLink, bothOpened, easy, difficult }) =>
    [id, selectedRooms, starts, withSessionLink, bothOpened, easy, difficult]), [
    ['chess', 1, 1, 1, 1, 1, 1],
    ['obby', 1, 0, 0, 0, 0, 0],
    ['tag', 1, 1, 0, 1, 1, 0],
  ])
})
