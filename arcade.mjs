import { randomInt } from 'node:crypto'
import { createChessGame, playChessMove } from './chess-engine.mjs'

export const roles = ['host', 'guest']
const rounds = {
  slash: { waves: 7, waveMs: 2300, goal: 10 },
  pulse: { waves: 8, waveMs: 2000, goal: 22 },
  flight: { waves: 7, waveMs: 2400, goal: 10 },
}

function uniqueSlots(size, count, random) {
  const slots = Array.from({ length: size }, (_, index) => index)
  return Array.from({ length: count }, () => slots.splice(random(slots.length), 1)[0])
}

function board(kind, wave, random) {
  if (kind === 'flight') return uniqueSlots(3, wave % 3 === 2 ? 2 : 1, random)
  if (kind === 'slash') return uniqueSlots(3, 2, random).map(slot => ({ slot, value: 1 }))
  return uniqueSlots(9, 5, random).map((slot, index) => ({ slot, value: [1, 1, 1, 2, -1][index] }))
}

export function createRound(kind, now, random = randomInt) {
  if (kind === 'chess') return { kind, chess: createChessGame(), colors: { white: 'host', black: 'guest' }, finished: false, scores: { host: 0, guest: 0 } }
  const config = rounds[kind]
  const startsAt = now + 2400
  return {
    kind, startsAt, waveEndsAt: startsAt + config.waveMs, endsAt: startsAt + config.waveMs * config.waves,
    wave: 0, waveMs: config.waveMs, waves: config.waves, goal: config.goal,
    board: board(kind, 0, random), scores: { host: 0, guest: 0 }, lanes: { host: 0, guest: 2 },
    acted: [], lastAction: { host: -Infinity, guest: -Infinity }, finished: false,
  }
}

export function advanceRound(round, now, connected = roles, random = randomInt) {
  if (round.kind === 'chess') return false
  if (round.finished || now < round.waveEndsAt) return false
  while (now >= round.waveEndsAt) {
    if (round.kind === 'flight') {
      for (const role of connected) {
        if (round.acted.includes(role) && !round.board.includes(round.lanes[role])) round.scores[role] += 1
      }
    }
    if (round.wave + 1 === round.waves) {
      round.finished = true
      break
    }
    round.wave += 1
    round.waveEndsAt += round.waveMs
    round.board = board(round.kind, round.wave, random)
    round.acted = []
  }
  return true
}

export function playChessAction(round, role, from, to, promotion) {
  if (round.kind !== 'chess' || round.finished) return false
  const next = playChessMove(round.chess, round.colors?.white === role ? 'w' : 'b', from, to, promotion)
  if (!next) return false
  round.chess = next
  round.finished = next.finished
  return true
}

export function playAction(round, role, wave, slot, now) {
  const size = round.kind === 'pulse' ? 9 : 3
  if (round.finished || wave !== round.wave || now < round.startsAt || now >= round.waveEndsAt ||
      !Number.isInteger(slot) || slot < 0 || slot >= size || now - round.lastAction[role] < 100) return false
  if (round.kind === 'slash' && (round.waveEndsAt - now) / round.waveMs > 0.5) return false
  if (round.kind === 'flight') {
    if (round.acted.includes(role) && round.lanes[role] === slot) return false
    round.lanes[role] = slot
    if (!round.acted.includes(role)) round.acted.push(role)
  } else {
    const target = round.board.find(target => target.slot === slot)
    if (!target || target.hitBy) return false
    target.hitBy = role
    round.scores[role] = Math.max(0, round.scores[role] + target.value)
  }
  round.lastAction[role] = now
  return true
}

export function roundSnapshot(round) {
  if (!round) return null
  const { lastAction, ...visible } = round
  return visible
}
