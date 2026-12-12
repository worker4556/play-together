export function createRoomAnalytics(now) {
  return {
    createdAt: now,
    guestConnected: false,
    bothReady: false,
    firstStartMs: null,
    bothPlayed: false,
    continued: false,
    firstGame: null,
    pendingDisconnects: new Set(),
    disconnects: 0,
    recoveries: [],
    ignoredRepeats: 0,
    games: new Map(),
  }
}

function gameStats(stats, id) {
  if (!stats.games.has(id)) {
    stats.games.set(id, {
      selected: false, starts: 0, bothPlayed: 0, easy: 0, difficult: 0,
    })
  }
  return stats.games.get(id)
}

export function recordRoomEvent(room, name, role, detail, now) {
  const stats = room.analytics
  switch (name) {
    case 'connect':
      if (role === 'guest') stats.guestConnected = true
      break
    case 'select':
      gameStats(stats, detail.gameId).selected = true
      break
    case 'ready':
      if (room.members.size === 2 && [...room.members.values()].every(member => member.ready)) {
        stats.bothReady = true
      }
      break
    case 'start': {
      stats.firstStartMs ??= Math.round(now - stats.createdAt)
      stats.firstGame ??= detail.gameId
      if (stats.firstGame !== detail.gameId) stats.continued = true
      const game = gameStats(stats, detail.gameId)
      game.starts += 1
      break
    }
    case 'disconnect':
      if (!room.launch) {
        stats.disconnects += 1
        stats.pendingDisconnects.add(role)
      }
      break
    case 'reconnect':
      if (stats.pendingDisconnects.delete(role)) stats.recoveries.push(detail.offlineMs)
      break
    case 'duplicate':
      stats.ignoredRepeats += 1
      break
  }
}

export function recordPlay(room, role) {
  if (room.roundPlayers.size === 2) return
  room.roundPlayers.add(role)
  if (room.roundPlayers.size < 2) return
  room.analytics.bothPlayed = true
  gameStats(room.analytics, room.launch.gameId).bothPlayed += 1
}

export function recordFeedback(room, vote) {
  gameStats(room.analytics, room.launch.gameId)[vote] += 1
}

function median(values) {
  if (!values.length) return null
  values.sort((a, b) => a - b)
  const middle = Math.floor(values.length / 2)
  return values.length % 2 ? values[middle] : Math.round((values[middle - 1] + values[middle]) / 2)
}

export function analyticsSnapshot(rooms, catalog, demo, startedAt) {
  const funnel = { created: rooms.size, guestConnected: 0, bothReady: 0, started: 0, bothPlayed: 0 }
  let continuedRooms = 0
  const durations = []
  const outages = []
  const reliability = { disconnects: 0, recovered: 0, medianOfflineMs: null, ignoredRepeats: 0 }
  const games = catalog.filter(game => !game.externalUrl).map(({ id, title }) => ({
    id, title, selectedRooms: 0, starts: 0, bothPlayed: 0, easy: 0, difficult: 0,
  }))
  for (const { analytics: stats } of rooms.values()) {
    if (stats.guestConnected) funnel.guestConnected += 1
    if (stats.bothReady) funnel.bothReady += 1
    if (stats.firstStartMs !== null) {
      funnel.started += 1
      durations.push(stats.firstStartMs)
    }
    if (stats.bothPlayed) funnel.bothPlayed += 1
    if (stats.continued) continuedRooms += 1
    reliability.disconnects += stats.disconnects
    reliability.recovered += stats.recoveries.length
    reliability.ignoredRepeats += stats.ignoredRepeats
    for (const outage of stats.recoveries) outages.push(outage)
    for (const game of games) {
      const recorded = stats.games.get(game.id)
      if (!recorded) continue
      if (recorded.selected) game.selectedRooms += 1
      game.starts += recorded.starts
      game.bothPlayed += recorded.bothPlayed
      game.easy += recorded.easy
      game.difficult += recorded.difficult
    }
  }
  reliability.medianOfflineMs = median(outages)
  return {
    startedAt, updatedAt: new Date().toISOString(), demo, funnel,
    medianFirstStartMs: median(durations), continuedRooms, reliability, games,
  }
}
