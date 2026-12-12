import { appendFileSync, readFileSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'

export function playerProfile({ profile, name } = {}) {
  const token = typeof profile === 'string' && /^[a-f0-9-]{36}$/.test(profile) ? profile : randomUUID()
  const id = createHash('sha256').update(token).digest('hex')
  return { id, name: typeof name === 'string' && name.trim() ? name.trim().slice(0, 24) : 'Игрок ' + id.slice(0, 6) }
}

export function outcome(round) {
  if (Number.isFinite(round.goal)) return round.scores.host + round.scores.guest >= round.goal ? 'team-win' : 'team-loss'
  const sideRole = side => side === 'w' ? round.colors.white : round.colors.black
  const state = round.chess || round.checkers
  if (state) {
    if (state.status.includes('Победили белые')) return sideRole('w')
    if (state.status.includes('Победили чёрные')) return sideRole('b')
    return 'draw'
  }
  if (round.ticTacToe) return round.symbols[round.ticTacToe.winner] || 'draw'
  if (round.backgammon) return round.backgammon.winner ? sideRole(round.backgammon.winner) : 'draw'
  const game = round.cards || round.uno || round.seaBattle || round.carcassonne
  if (game) return game.winner || 'draw'
  const { host, guest } = round.scores
  return host === guest ? 'draw' : host > guest ? 'host' : 'guest'
}

export function createLeaderboard(path) {
  const sessions = new Map()
  function apply(entry) {
    if (entry.startedAt && !sessions.has(entry.id)) sessions.set(entry.id, entry)
    if (entry.finishedAt && sessions.has(entry.id) && !sessions.get(entry.id).finishedAt) Object.assign(sessions.get(entry.id), entry)
  }
  if (path) {
    try {
      for (const line of readFileSync(path, 'utf8').split('\n')) {
        if (!line.trim()) continue
        try { apply(JSON.parse(line)) } catch { console.warn('Skipped unreadable leaderboard entry') }
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  function save(entry) {
    apply(entry)
    if (path) {
      try { appendFileSync(path, JSON.stringify(entry) + '\n', { mode: 0o600 }) }
      catch (error) { console.error('Leaderboard persistence failed:', error.message) }
    }
  }
  return {
    start(room) {
      save({
        id: room.launch.id, game: room.launch.gameId, startedAt: new Date().toISOString(),
        players: Object.fromEntries([...room.members.values()].map(member => [member.role, member.profile])),
      })
    },
    cancel(room) {
      save({ id: room.launch.id, finishedAt: new Date().toISOString(), outcome: 'cancelled' })
    },
    finish(room) {
      const session = sessions.get(room.launch.id)
      if (!session || session.finishedAt) return
      save({ id: session.id, finishedAt: new Date().toISOString(), outcome: outcome(room.round) })
    },
    snapshot(catalog, game) {
      const rows = new Map()
      const recent = []
      for (const session of sessions.values()) {
        if (game && session.game !== game) continue
        const { players, finishedAt, outcome } = session
        const eligible = players.host.id !== players.guest.id
        recent.push({
          game: session.game, startedAt: session.startedAt, finishedAt, outcome,
          players: { host: players.host.name, guest: players.guest.name }, eligible,
        })
        if (!finishedAt || !eligible || outcome === 'cancelled') continue
        for (const [role, player] of Object.entries(players)) {
          if (!rows.has(player.id)) rows.set(player.id, { points: 0, wins: 0, draws: 0, losses: 0, played: 0 })
          const row = rows.get(player.id)
          row.name = player.name
          row.played++
          if (outcome === role || outcome === 'team-win') { row.wins++; row.points += 3 }
          else if (outcome === 'draw') { row.draws++; row.points++ }
          else row.losses++
        }
      }
      return {
        games: catalog.map(({ id, title }) => ({ id, title })),
        ranking: [...rows.values()].sort((a,b) => b.points - a.points || b.wins - a.wins || a.name.localeCompare(b.name)),
        sessions: recent.length, completed: recent.filter(item => item.finishedAt && item.outcome !== 'cancelled').length,
        recent: recent.slice(-30).reverse(),
      }
    },
  }
}
