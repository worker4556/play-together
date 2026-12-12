import { randomInt } from 'node:crypto'
import { tableSports, createTableSport, tickTableSport } from './table-sports.mjs'
import { cardKinds, createCards, cardsSnapshot } from './cards.mjs'
import { billiards, createBilliards } from './billiards.mjs'
import { createChessGame, playChessMove } from './chess-engine.mjs'
import { createCheckersGame, playCheckersMove } from './checkers-engine.mjs'
import { createTicTacToeGame, playTicTacToeMove } from './tic-tac-toe-engine.mjs'
import { createBackgammonGame, rollBackgammonDice, playBackgammonMove } from './backgammon-engine.mjs'
import { createUnoGame, declareUno, playUnoCard, drawUnoCard, keepUnoCard, resolveWild4, unoSnapshot } from './uno-engine.mjs'
import { createSeaBattleGame, rerollSeaBattleFleet, readySeaBattleFleet, fireSeaBattle, seaBattleSnapshot } from './sea-battle-engine.mjs'
import { createCarcassonneGame, rotateCarcassonneTile, placeCarcassonneTile } from './carcassonne-engine.mjs'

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
  if (tableSports.includes(kind)) return createTableSport(kind, now)
  if (cardKinds.includes(kind)) return { kind, cards: createCards(kind), scores: { host: 0, guest: 0 }, finished: false }
  if (Object.hasOwn(billiards, kind)) return createBilliards(kind)
  if (kind === 'chess') return { kind, chess: createChessGame(), colors: { white: 'host', black: 'guest' }, finished: false, scores: { host: 0, guest: 0 } }
  if (kind === 'checkers') return { kind, checkers: createCheckersGame(), colors: { white: 'host', black: 'guest' }, finished: false, scores: { host: 0, guest: 0 } }
  if (kind === 'tic-tac-toe') return { kind, ticTacToe: createTicTacToeGame(), symbols: { X: 'host', O: 'guest' }, finished: false, scores: { host: 0, guest: 0 } }
  if (kind === 'backgammon') return { kind, backgammon: createBackgammonGame(), colors: { white: 'host', black: 'guest' }, finished: false, scores: { host: 0, guest: 0 } }
  if (kind === 'uno') return { kind, uno: createUnoGame(), finished: false, scores: { host: 0, guest: 0 } }
  if (kind === 'sea-battle') return { kind, seaBattle: createSeaBattleGame(), finished: false, scores: { host: 0, guest: 0 } }
  if (kind === 'carcassonne') return { kind, carcassonne: createCarcassonneGame(), finished: false, scores: { host: 0, guest: 0 } }
  const config = rounds[kind]
  const startsAt = now + 2400
  return {
    kind, startsAt, waveEndsAt: startsAt + config.waveMs, endsAt: startsAt + config.waveMs * config.waves,
    wave: 0, waveMs: config.waveMs, waves: config.waves, goal: config.goal,
    board: board(kind, 0, random), scores: { host: 0, guest: 0 }, lanes: { host: 0, guest: 2 },
    acted: [], lastAction: { host: -Infinity, guest: -Infinity }, finished: false, pausedAt: null,
  }
}

export function advanceRound(round, now, connected = roles, random = randomInt) {
  if (round.sport) return tickTableSport(round, now, connected)
  if (!Object.hasOwn(rounds, round.kind)) return false
  if (round.finished || round.pausedAt !== null || now < round.waveEndsAt) return false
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

export function pauseRound(round, now) {
  if (!round || !Number.isFinite(round.waveEndsAt) || round.finished || round.pausedAt !== null) return false
  round.pausedAt = now
  return true
}

export function resumeRound(round, now) {
  if (!round || round.pausedAt == null) return false
  const downtime = now - round.pausedAt
  round.waveEndsAt += downtime
  if (round.sport) round.sport.serveAt += downtime
  else {
    round.startsAt += downtime
    round.endsAt += downtime
  }
  round.pausedAt = null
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

export function playCheckersAction(round, role, from, to) {
  if (round.kind !== 'checkers' || round.finished) return false
  const next = playCheckersMove(round.checkers, round.colors?.white === role ? 'w' : 'b', from, to)
  if (!next) return false
  round.checkers = next
  round.finished = next.finished
  return true
}

export function playTicTacToeAction(round, role, cell) {
  if (round.kind !== 'tic-tac-toe' || round.finished) return false
  const symbol = round.symbols?.X === role ? 'X' : 'O'
  const next = playTicTacToeMove(round.ticTacToe, symbol, cell)
  if (!next) return false
  round.ticTacToe = next
  round.finished = next.finished
  return true
}

export function rollBackgammonAction(round, role, values) {
  if(round.kind!=='backgammon'||round.finished)return false
  const next=rollBackgammonDice(round.backgammon,round.colors?.white===role?'w':'b',values)
  if(!next)return false
  round.backgammon=next;return true
}

export function playBackgammonAction(round, role, from, to, die) {
  if(round.kind!=='backgammon'||round.finished)return false
  const next=playBackgammonMove(round.backgammon,round.colors?.white===role?'w':'b',from,to,die)
  if(!next)return false
  round.backgammon=next;round.finished=next.finished;return true
}

export function playUnoAction(round, role, action) {
  if(round.kind!=='uno'||round.finished)return false
  let next
  if(action.kind==='play')next=playUnoCard(round.uno,role,action.index,action.color)
  if(action.kind==='draw')next=drawUnoCard(round.uno,role)
  if(action.kind==='keep')next=keepUnoCard(round.uno,role)
  if(action.kind==='declare')next=declareUno(round.uno,role)
  if(action.kind==='wild4')next=resolveWild4(round.uno,role,action.challenge)
  if(!next)return false
  round.uno=next;round.finished=next.finished;return true
}

export function playSeaBattleAction(round,role,action){
  if(round.kind!=='sea-battle'||round.finished)return false
  let next
  if(action.kind==='reroll')next=rerollSeaBattleFleet(round.seaBattle,role)
  if(action.kind==='ready')next=readySeaBattleFleet(round.seaBattle,role)
  if(action.kind==='fire')next=fireSeaBattle(round.seaBattle,role,action.cell)
  if(!next)return false
  round.seaBattle=next;round.finished=next.finished;return true
}

export function playCarcassonneAction(round,role,action){
  if(round.kind!=='carcassonne'||round.finished)return false
  let next
  if(action.kind==='rotate')next=rotateCarcassonneTile(round.carcassonne,role)
  if(action.kind==='place')next=placeCarcassonneTile(round.carcassonne,role,action.x,action.y)
  if(!next)return false
  round.carcassonne=next;round.scores={...next.scores};round.finished=next.finished;return true
}

export function playAction(round, role, wave, slot, now) {
  if (!Object.hasOwn(rounds, round.kind)) return false
  const size = round.kind === 'pulse' ? 9 : 3
  if (round.finished || round.pausedAt !== null || wave !== round.wave || now < round.startsAt || now >= round.waveEndsAt ||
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

export function roundSnapshot(round, role) {
  if (!round) return null
  if (round.sport) {
    const { ball, paddles } = round.sport
    return { kind: round.kind, finished: round.finished, pausedAt: round.pausedAt, scores: round.scores,
      sport: { ball, paddles: Object.fromEntries(Object.entries(paddles).map(([side, { x, y }]) => [side, { x, y }])) } }
  }
  if (round.cards) return { ...round, cards: cardsSnapshot(round.cards, role) }
  if(round.kind==='uno')return {...round,uno:unoSnapshot(round.uno,role)}
  if(round.kind==='sea-battle')return {...round,seaBattle:seaBattleSnapshot(round.seaBattle,role)}
  if(round.kind==='carcassonne'){
    const {deck,...visible}=round.carcassonne
    return {...round,carcassonne:{...visible,deckCount:deck.length}}
  }
  const { lastAction, ...visible } = round
  return visible
}
