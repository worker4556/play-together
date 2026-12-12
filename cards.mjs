import { randomInt } from 'node:crypto'

export const cardKinds = ['double-klondike', 'spider-duel', 'durak', 'war', 'crazy-eights', 'gin', 'blackjack']
const roles = ['host', 'guest']
const other = role => role === 'host' ? 'guest' : 'host'
const rank = card => card % 13 + 1
const suit = card => Math.floor(card / 13)
const high = card => rank(card) === 1 ? 14 : rank(card)
const red = card => suit(card) < 2
const deck = (minimum = 1) => {
  const cards = Array.from({ length: 52 }, (_, i) => i).filter(c => minimum === 1 || high(c) >= minimum)
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[cards[i], cards[j]] = [cards[j], cards[i]]
  }
  return cards
}
const klondike = () => {
  const stock = deck()
  return { stock, waste: [], columns: Array.from({ length: 7 }, (_, i) => stock.splice(0, i + 1)), hidden: [0,1,2,3,4,5,6] }
}

export function createCards(kind) {
  const stock = deck(kind === 'durak' ? 6 : 1)
  const size = { durak: 6, war: 26, 'crazy-eights': 5, gin: 10, blackjack: 2 }[kind] || 0
  const hands = Object.fromEntries(roles.map(role => [role, stock.splice(0, size)]))
  const discard = kind === 'gin' || kind === 'crazy-eights' ? [stock.pop()] : []
  const spider = kind === 'spider-duel' ? spiderLayout() : null
  return {
    kind, stock, hands, discard, turn: 'host', phase: 'draw', scores: { host: 0, guest: 0 }, finished: false,
    trump: kind === 'durak' ? suit(stock[0]) : null, chosenSuit: discard.length ? suit(discard[0]) : null,
    pairs: [], attacker: 'host', pot: [], shown: [], ready: [], dealer: kind === 'blackjack' ? 'guest' : undefined,
    ...(kind === 'double-klondike' ? { layouts: { host: klondike(), guest: klondike() }, foundations: Array(4).fill(0) } : {}),
    ...(spider ? { layouts: { host: spider, guest: structuredClone(spider) } } : {}),
  }
}

function spiderLayout() {
  const stock = [...deck(), ...deck()].map(card => 39 + card % 13)
  for (let i = stock.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[stock[i], stock[j]] = [stock[j], stock[i]]
  }
  const columns = Array.from({ length: 10 }, (_, i) => stock.splice(0, i < 4 ? 6 : 5))
  return { stock, columns, hidden: columns.map(column => column.length - 1) }
}

function spiderMoves(layout) {
  const { columns, hidden, stock } = layout
  const moves = []
  if (stock.length && columns.every(column => column.length)) moves.push({ type: 'deal', label: 'Раздать ряд' })
  columns.forEach((column, from) => {
    for (let index = column.length - 1; index >= hidden[from]; index--) {
      const card = column[index]
      if (index + 1 < column.length && rank(card) !== rank(column[index + 1]) + 1) break
      columns.forEach((target, to) => {
        if (to === from || (target.length && rank(target.at(-1)) !== rank(card) + 1)) return
        moves.push({ type: 'tableau', from, index, to, card, label: `Из столбца ${from + 1} в ${to + 1}` })
      })
    }
  })
  return moves
}

function playSpider(game, role, action) {
  const { columns, hidden, stock } = game.layouts[role]
  if (action.type === 'deal') columns.forEach(column => column.push(stock.pop()))
  else columns[action.to].push(...columns[action.from].splice(action.index))
  columns.forEach((column, index) => {
    while (column.length - hidden[index] >= 13 &&
        column.slice(-13).every((card, i) => rank(card) === 13 - i)) {
      column.splice(-13)
      game.scores[role]++
    }
    hidden[index] = Math.min(hidden[index], Math.max(0, column.length - 1))
  })
  if (game.scores[role] === 8) finish(game, role)
  else if (roles.every(side => !spiderMoves(game.layouts[side]).length)) {
    finish(game, game.scores.host === game.scores.guest ? null : game.scores.host > game.scores.guest ? 'host' : 'guest')
  }
}

function finish(game, winner) {
  game.finished = true
  game.winner = winner
}

function blackjackTotal(hand) {
  let total = hand.reduce((sum, card) => sum + Math.min(rank(card), 10), 0)
  if (hand.some(card => rank(card) === 1) && total <= 11) total += 10
  return total
}

function deadwood(hand) {
  const values = hand.map(card => Math.min(rank(card), 10))
  const count = 1 << hand.length
  const costs = new Uint8Array(count)
  const melds = []
  for (let mask = 1; mask < count; mask++) {
    const bit = mask & -mask
    costs[mask] = costs[mask ^ bit] + values[31 - Math.clz32(bit)]
    const cards = hand.filter((_, i) => mask & (1 << i)).sort((a,b) => a-b)
    if (cards.length < 3) continue
    if (cards.every(c => rank(c) === rank(cards[0])) ||
        cards.every((c,i) => suit(c) === suit(cards[0]) && c === cards[0] + i)) melds.push(mask)
  }
  for (const meld of melds) for (let mask = meld; mask < count; mask++) {
    if ((mask & meld) === meld) costs[mask] = Math.min(costs[mask], costs[mask ^ meld])
  }
  return costs[count - 1]
}

function solitaireMoves(game, role) {
  const { columns, hidden, waste } = game.layouts[role]
  const moves = [{ type: 'cycle', label: 'Перелистнуть колоду' }]
  const sources = columns.flatMap((column, from) => column.slice(hidden[from]).map((card, index) => ({ from, index: index + hidden[from], card })))
  if (waste.length) sources.push({ from: 7, index: waste.length - 1, card: waste.at(-1) })
  for (const { from, index, card } of sources) {
    const last = from === 7 || index === columns[from].length - 1
    if (last && game.foundations[suit(card)] % 13 + 1 === rank(card) && game.foundations[suit(card)] < 26) {
      moves.push({ type: 'foundation', from, index, card, label: 'В общую стопку' })
    }
    columns.forEach((column, to) => {
      const top = column.at(-1)
      if (from !== to && (top === undefined ? rank(card) === 13 : red(top) !== red(card) && rank(top) === rank(card) + 1)) {
        moves.push({ type: 'tableau', from, index, to, card, label: 'В столбец ' + (to + 1) })
      }
    })
  }
  return moves
}

function actions(game, role) {
  if (game.finished) return []
  const move = (type, label, extra = {}) => ({ type, label, ...extra })
  const hand = game.hands[role]
  if (game.kind === 'double-klondike') return solitaireMoves(game, role)
  if (game.kind === 'spider-duel') return spiderMoves(game.layouts[role])
  if (game.kind === 'war') return game.ready.includes(role) ? [] : [move('reveal', 'Открыть карту')]
  if (role !== game.turn) return []
  if (game.kind === 'blackjack') return [move('draw', 'Взять карту'), move('stand', 'Остановиться')]
  if (game.kind === 'crazy-eights') {
    const top = game.discard.at(-1)
    return [move('draw', 'Взять карту или пропустить'), ...hand.flatMap(card =>
      rank(card) === 8 ? [0,1,2,3].map(color => move('play', 'Назначить масть', { card, color })) :
        suit(card) === game.chosenSuit || rank(card) === rank(top) ? [move('play', 'Сыграть', { card })] : [])]
  }
  if (game.kind === 'gin') {
    if (game.phase === 'draw') return [move('draw','Из колоды'), move('discard-draw','Из сброса')]
    return hand.map(card => move('play', 'Сбросить', { card }))
  }
  const defender = other(game.attacker)
  const pending = game.pairs.find(pair => pair.cover === undefined)
  if (role === defender) return [move('take', 'Забрать карты'), ...hand.filter(card =>
    suit(card) === suit(pending.attack) ? high(card) > high(pending.attack) : suit(card) === game.trump
  ).map(card => move('play', 'Отбиться', { card }))]
  const ranks = game.pairs.flatMap(pair => [pair.attack, pair.cover]).filter(c => c !== undefined).map(rank)
  const canAdd = game.pairs.length < 6 && game.hands[defender].length > 0
  return [
    ...(game.pairs.length ? [move('pass','Бито')] : []),
    ...hand.filter(card => canAdd && (!ranks.length || ranks.includes(rank(card)))).map(card => move('play','Атаковать', { card })),
  ]
}

export function playCards(game, role, index, version) {
  if (version !== (game.revision || 0) || !Number.isInteger(index)) return false
  const action = actions(game, role)[index]
  if (!action) return false
  game.revision = version + 1
  const foe = other(role), hand = game.hands[role]
  const { type, card } = action
  if (type === 'play') hand.splice(hand.indexOf(card), 1)
  if (game.kind === 'spider-duel') {
    playSpider(game, role, action)
  } else if (game.kind === 'double-klondike') {
    const layout = game.layouts[role]
    if (type === 'cycle') {
      if (!layout.stock.length) layout.stock = layout.waste.splice(0)
      else layout.waste.push(layout.stock.shift())
    } else {
      const source = action.from === 7 ? layout.waste : layout.columns[action.from]
      const cards = source.splice(action.index)
      if (action.from !== 7) layout.hidden[action.from] = Math.min(layout.hidden[action.from], Math.max(0, source.length - 1))
      if (type === 'tableau') layout.columns[action.to].push(...cards)
      else {
        game.foundations[suit(card)]++
        game.scores[role]++
        if (game.scores[role] === 52 || game.foundations.every(n => n === 26)) {
          finish(game, game.scores[role] === game.scores[foe] ? null : game.scores[role] > game.scores[foe] ? role : foe)
        }
      }
    }
  } else if (game.kind === 'war') {
    game.ready.push(role)
    if (game.ready.length === 2) {
      game.ready = []
      for (const side of roles) if (game.pot.length && game.hands[side].length > 1) game.pot.push(game.hands[side].shift())
      game.shown = roles.map(side => game.hands[side].shift())
      game.pot.push(...game.shown)
      const difference = high(game.shown[0]) - high(game.shown[1])
      if (difference) game.hands[difference > 0 ? 'host' : 'guest'].push(...game.pot.splice(0))
      if (roles.some(side => !game.hands[side].length) || game.revision >= 1000) {
        const [a,b] = roles.map(side => game.hands[side].length)
        finish(game, a === b ? null : a > b ? 'host' : 'guest')
      }
    }
  } else if (game.kind === 'blackjack') {
    if (type === 'draw') hand.push(game.stock.pop())
    if (type === 'stand' || blackjackTotal(hand) >= 21) {
      if (role !== game.dealer && blackjackTotal(hand) <= 21) game.turn = foe
      else {
        const bettor = other(game.dealer)
        const a = blackjackTotal(game.hands[bettor]), b = blackjackTotal(game.hands[game.dealer])
        finish(game, a > 21 ? game.dealer : b > 21 || a > b ? bettor : a === b ? null : game.dealer)
      }
    }
  } else if (game.kind === 'gin') {
    if (type === 'play') {
      game.discard.push(card)
      if (!deadwood(hand)) finish(game, role)
      else if (game.stock.length <= 2) finish(game, null)
      game.turn = foe
      game.phase = 'draw'
    } else {
      hand.push(type === 'draw' ? game.stock.pop() : game.discard.pop())
      game.phase = 'discard'
    }
  } else if (game.kind === 'crazy-eights') {
    if (type === 'draw') {
      if (!game.stock.length) {
        const top = game.discard.pop()
        game.stock = game.discard.splice(0)
        for (let i = game.stock.length - 1; i > 0; i--) {
          const j = randomInt(i + 1)
          ;[game.stock[i], game.stock[j]] = [game.stock[j], game.stock[i]]
        }
        game.discard.push(top)
      }
      if (game.stock.length) hand.push(game.stock.pop())
      else finish(game, hand.length === game.hands[foe].length ? null : hand.length < game.hands[foe].length ? role : foe)
    } else {
      game.discard.push(card)
      game.chosenSuit = action.color ?? suit(card)
      if (!hand.length) finish(game, role)
    }
    game.turn = foe
  } else {
    const attacking = role === game.attacker
    if (type === 'play') {
      if (attacking) game.pairs.push({ attack: card })
      else game.pairs.at(-1).cover = card
      game.turn = foe
    } else {
      if (type === 'take') hand.push(...game.pairs.flatMap(pair => [pair.attack, pair.cover]).filter(c => c !== undefined))
      for (const side of [game.attacker, other(game.attacker)]) {
        while (game.hands[side].length < 6 && game.stock.length) game.hands[side].push(game.stock.pop())
      }
      game.pairs = []
      if (type === 'pass') game.attacker = foe
      game.turn = game.attacker
      if (!game.stock.length && roles.some(side => !game.hands[side].length)) {
        finish(game, !game.hands.host.length && !game.hands.guest.length ? null : !game.hands.host.length ? 'host' : 'guest')
      }
    }
  }
  return true
}

export function cardsSnapshot(game, role) {
  const layout = game.layouts?.[role]
  const hand = game.hands[role]
  return {
    revision: game.revision || 0, actions: actions(game, role), turn: game.turn,
    hand: game.kind === 'war' ? [] : hand, opponentCount: game.layouts ? 52 - game.scores[other(role)] : game.hands[other(role)].length,
    ownCount: game.kind === 'war' ? hand.length : undefined, stockCount: layout?.stock.length ?? game.stock.length,
    top: game.discard.at(-1), trump: game.trump, chosenSuit: game.chosenSuit, pairs: game.pairs,
    shown: game.kind === 'blackjack' && game.finished ? game.hands[other(role)] : game.shown,
    total: game.kind === 'blackjack' ? blackjackTotal(hand) : undefined, dealer: game.dealer,
    layout: layout && { waste: layout.waste?.at(-1), columns: layout.columns.map((col,i) => col.map((card,j) => j < layout.hidden[i] ? null : card)), foundations: game.foundations },
    winner: game.winner,
  }
}
