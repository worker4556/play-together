import { randomInt } from 'node:crypto'
import { outcome } from './leaderboard.mjs'
import { roundSnapshot } from './arcade.mjs'

export function shuffled(ids) {
  const order = [...ids]
  for (let i = order.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    const item = order[i]
    order[i] = order[j]
    order[j] = item
  }
  return order
}

export function newSeries() {
  const pool = ['slash', 'flight', 'pulse', 'air-hockey', 'ping-pong', 'tic-tac-toe', 'blackjack']
  return { games: shuffled(pool).slice(0, 5), results: [], host: 0, guest: 0 }
}

export function recordResult(room) {
  const { recap, round, series } = room
  if (recap.last === room.launch.id) return
  recap.last = room.launch.id
  recap.games[round.kind] = (recap.games[round.kind] || 0) + 1
  const winner = outcome(round)
  recap.results[winner]++
  if (!series || series.results.length === 5) return
  let point = winner
  if (Number.isFinite(round.goal)) {
    const { host, guest } = round.scores
    point = host === guest ? 'draw' : host > guest ? 'host' : 'guest'
  }
  series.results.push(point)
  if (point === 'host' || point === 'guest') series[point]++
  if (series.results.length === 5) recap.lastSeries = series
}

export function spectatorState(room) {
  const { round, launch, gameId, series, recap } = room
  const hidden = !!(round?.cards || round?.uno || round?.seaBattle)
  return {
    members: [...(room.members?.values() || [])].map(({ role, profile }) => ({ role, name: profile.name })),
    gameId, series, recap, serverTime: Date.now(), hidden,
    launch: launch && { id: launch.id, gameId },
    round: hidden ? null : roundSnapshot(round, 'host'),
    finished: !!round?.finished,
    result: round?.finished ? outcome(round) : null,
    moves: room.moves,
  }
}
