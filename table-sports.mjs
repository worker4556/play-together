export const tableSports = ['air-hockey', 'ping-pong']
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
const opponent = role => role === 'host' ? 'guest' : 'host'

export function createTableSport(kind, now) {
  const paddles = Object.fromEntries(['host', 'guest'].map((role, i) => {
    const x = i ? .9 : .1
    return [role, { x, y: .5, targetX: x, targetY: .5 }]
  }))
  return {
    kind, sport: { paddles, ball: { x: .5, y: .5, vx: .48, vy: .19 }, serveAt: now + 800 },
    scores: { host: 0, guest: 0 }, finished: false, pausedAt: null, waveEndsAt: now + 33,
  }
}

export function aimTableSport(round, role, x, y) {
  if (!round.sport || round.pausedAt != null || round.finished || !Number.isFinite(x) || !Number.isFinite(y)) return false
  const paddle = round.sport.paddles[role]
  paddle.targetX = clamp(x, role === 'host' ? .05 : .55, role === 'host' ? .45 : .95)
  paddle.targetY = clamp(y, .09, .91)
  return true
}

export function tickTableSport(round, now, connected) {
  if (round.pausedAt != null || round.finished || now < round.waveEndsAt) return false
  round.waveEndsAt = now + 33
  if (connected.length !== 2) return false
  const air = round.kind === 'air-hockey'
  const { paddles, ball, serveAt } = round.sport
  for (const paddle of Object.values(paddles)) {
    if (air) paddle.x += clamp(paddle.targetX - paddle.x, -.055, .055)
    paddle.y += clamp(paddle.targetY - paddle.y, -.085, .085)
  }
  if (now < serveAt) return true
  for (let step = 0; step < 3; step++) {
    ball.x += ball.vx * .011
    ball.y += ball.vy * .011
    if (ball.y < .025 || ball.y > .975) {
      ball.y = clamp(ball.y, .025, .975)
      ball.vy *= -1
    }
    for (const [role, paddle] of Object.entries(paddles)) {
      const direction = role === 'host' ? 1 : -1
      if (ball.vx * direction >= 0) continue
      const dx = (ball.x - paddle.x) * 2
      const dy = ball.y - paddle.y
      if (air ? Math.hypot(dx, dy) > .115 : Math.abs(dx) > .055 || Math.abs(dy) > .155) continue
      ball.vx = direction * Math.min(.95, Math.abs(ball.vx) + .045)
      ball.vy = clamp(dy * (air ? 6 : 3.5), -.95, .95)
    }
    if (ball.x >= .018 && ball.x <= .982) continue
    if (air && Math.abs(ball.y - .5) > .22) {
      ball.x = clamp(ball.x, .018, .982)
      ball.vx *= -1
      continue
    }
    const scorer = ball.x < .5 ? 'guest' : 'host'
    const score = ++round.scores[scorer]
    round.finished = air ? score >= 7 : score >= 11 && score - round.scores[opponent(scorer)] >= 2
    Object.assign(ball, { x: .5, y: .5, vx: scorer === 'host' ? -.48 : .48, vy: score % 2 ? .24 : -.24 })
    round.sport.serveAt = now + 850
    break
  }
  return true
}
