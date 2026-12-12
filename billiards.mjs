export const billiards = {
  pyramid: { balls: 15, goal: 8, radius: .018 },
  amerikanka: { balls: 15, goal: 8, radius: .026, scratchScores: true },
  pool: { balls: 15, goal: 8, radius: .034 },
  nineball: { balls: 9, goal: 5, radius: .034 },
}

export function createBilliards(kind) {
  const rules = billiards[kind]
  const balls = [{ x: .25, y: .25 }]
  for (let row = 0; balls.length <= rules.balls; row++) {
    for (let col = 0; col <= row && balls.length <= rules.balls; col++) {
      balls.push({ x: .67 + row * .022, y: .25 + (col - row / 2) * .026 })
    }
  }
  return { kind, balls, turn: 'host', scores: { host: 0, guest: 0 }, finished: false }
}

export function shoot(round, role, angle, power) {
  if (!Object.hasOwn(billiards, round.kind) || round.finished || round.turn !== role ||
      !Number.isFinite(angle) || !Number.isFinite(power) || power < .1 || power > 1) return false
  const rules = billiards[round.kind]
  const radius = .012
  const pockets = [0, .5, 1].flatMap(x => [0, .5].map(y => ({ x, y })))
  const balls = round.balls.map(ball => ball && { ...ball, vx: 0, vy: 0 })
  balls[0].vx = Math.cos(angle) * .027 * power
  balls[0].vy = Math.sin(angle) * .027 * power
  let sunk = 0
  for (let step = 0; step < 420; step++) {
    for (const [i, ball] of balls.entries()) {
      if (!ball) continue
      ball.x += ball.vx
      ball.y += ball.vy
      if (pockets.some(p => Math.hypot(p.x - ball.x, p.y - ball.y) < rules.radius)) {
        balls[i] = null
        if (i) sunk++
        continue
      }
      for (const [axis, speed, limit] of [['x', 'vx', 1], ['y', 'vy', .5]]) {
        if (ball[axis] >= radius && ball[axis] <= limit - radius) continue
        ball[axis] = Math.max(radius, Math.min(limit - radius, ball[axis]))
        ball[speed] *= -.8
      }
      ball.vx *= .986
      ball.vy *= .986
    }
    for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i], b = balls[j]
      if (!a || !b) continue
      const distance = Math.hypot(b.x - a.x, b.y - a.y)
      if (!distance || distance >= radius * 2) continue
      const dx = (b.x - a.x) / distance, dy = (b.y - a.y) / distance
      const overlap = (radius * 2 - distance) / 2
      a.x -= dx * overlap; a.y -= dy * overlap
      b.x += dx * overlap; b.y += dy * overlap
      const impulse = Math.max(0, (a.vx - b.vx) * dx + (a.vy - b.vy) * dy)
      a.vx -= impulse * dx; a.vy -= impulse * dy
      b.vx += impulse * dx; b.vy += impulse * dy
    }
  }
  const scratch = !balls[0]
  if (scratch) {
    for (let x = .15; x <= .85 && !balls[0]; x += .04) {
      for (let y = .1; y <= .4 && !balls[0]; y += .04) {
        if (balls.every(ball => !ball || Math.hypot(ball.x - x, ball.y - y) > radius * 2)) balls[0] = { x, y }
      }
    }
  }
  round.balls = balls.map(ball => ball && { x: ball.x, y: ball.y })
  round.scores[role] += sunk + Number(scratch && rules.scratchScores === true)
  round.finished = round.scores[role] >= rules.goal || balls.slice(1).every(ball => !ball)
  if (!sunk || (scratch && !rules.scratchScores)) round.turn = role === 'host' ? 'guest' : 'host'
  return true
}
