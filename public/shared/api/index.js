export const byId = id => document.getElementById(id)

export function roomKey(id) {
  return 'play-together:room:' + id
}

export function startKey(id) {
  return 'play-together:start:' + id
}

export function feedbackKey(roomId) {
  return 'play-together:feedback:' + roomId
}

export function commandId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

export async function post(path, data = {}) {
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

export function roomPath(session, action) {
  return '/api/rooms/' + session.roomId + '/' + action + '?token=' + encodeURIComponent(session.token)
}

export function roomUrl(session, path = '/') {
  const url = new URL(path, location.origin)
  url.searchParams.set('room', session.roomId)
  return url.href
}

export function shareOrigin(state) {
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
  return local && location.protocol === 'http:' && !state?.pilotEntry && state?.lanOrigin
    ? state.lanOrigin : location.origin
}

export function inviteUrl(session, state) {
  return roomUrl(session, new URL(state?.pilotEntry ?? '/', shareOrigin(state)))
}

export function loadSession(roomId) {
  if (!roomId) return null
  try {
    return JSON.parse(localStorage.getItem(roomKey(roomId)))
  } catch {
    return null
  }
}

export function saveSession(session) {
  localStorage.setItem(roomKey(session.roomId), JSON.stringify(session))
}

export function loadLastStart(roomId) {
  try {
    return JSON.parse(sessionStorage.getItem(startKey(roomId)))
  } catch {
    return null
  }
}

export function saveLastStart(roomId, data) {
  sessionStorage.setItem(startKey(roomId), JSON.stringify(data))
}

export function setNotice(message = '') {
  const node = byId('notice')
  node.textContent = message
  node.hidden = !message
}

export function setConnection(label = '', live = false) {
  const node = byId('connection')
  if (!node) return
  node.textContent = label || ''
  node.classList.toggle('live', live)
  node.hidden = !label
}

export function roomEvents(path) {
  if (location.protocol !== 'https:' || !document.querySelector('meta[name="pilot"]')) {
    return new EventSource(path)
  }
  const events = new EventTarget()
  let socket, retry, heartbeatTimer
  let closed = false
  let attempts = 0

  events.close = () => {
    closed = true
    events.readyState = EventSource.CLOSED
    clearTimeout(retry)
    clearTimeout(heartbeatTimer)
    socket.close()
  }

  function open() {
    events.readyState = EventSource.CONNECTING
    socket = new WebSocket('wss://' + location.host + path)
    const current = socket
    function expectTraffic() {
      clearTimeout(heartbeatTimer)
      heartbeatTimer = setTimeout(() => current.close(), 12000)
    }

    expectTraffic()
    current.onmessage = ({ data }) => {
      if (closed) return
      expectTraffic()
      const match = data.match(/^(?:event: (\w+)\n)?data: (.+)\n\n$/)
      if (!match) return
      const event = new MessageEvent(match[1] || 'message', { data: match[2] })
      if (match[1]) {
        events.dispatchEvent(event)
      } else {
        attempts = 0
        events.readyState = EventSource.OPEN
        events.onmessage?.(event)
      }
    }
    current.onclose = () => {
      clearTimeout(heartbeatTimer)
      if (closed) return
      events.readyState = EventSource.CONNECTING
      attempts = Math.min(attempts + 1, 10)
      retry = setTimeout(open, 500 * attempts)
      events.onerror?.()
    }
  }
  open()
  return events
}
