import { chessLegalMoves } from '/chess-engine.js'
import { checkersLegalMoves } from '/checkers-engine.js'
import { backgammonLegalMoves } from '/backgammon-engine.js'

const byId = id => document.getElementById(id)
const board = byId('arcade-board')
let current
let launch
let player
let active
let send
let previousState
let syncedAt
let syncedNow
let lastInput = 0
let chessSelected = null
let checkersSelected = null
let backgammonSelected = null
const chessGlyph = { K:'♔',Q:'♕',R:'♖',B:'♗',N:'♘',P:'♙',k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟' }

function buttonFor(slot) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'arcade-cell'
  const number = document.createElement('span')
  number.className = 'arcade-key'
  number.textContent = String(slot + 1)
  const marker = document.createElement('span')
  marker.className = 'arcade-marker'
  marker.setAttribute('aria-hidden', 'true')
  button.append(number, marker)
  if (current.kind === 'flight') {
    for (const role of ['host', 'guest']) {
      const craft = document.createElement('span')
      craft.className = 'aircraft ' + role
      craft.setAttribute('aria-hidden', 'true')
      button.append(craft)
    }
  }
  button.onclick = () => perform(slot)
  return button
}

function paintBoard(update) {
  const size = current.kind === 'pulse' ? 9 : 3
  if (update || board.children.length !== size) {
    board.className = 'arcade-board ' + current.kind + '-board'
    board.replaceChildren(...Array.from({ length: size }, (_, slot) => buttonFor(slot)))
  }
  for (const [slot, button] of [...board.children].entries()) {
    const isFlight = current.kind === 'flight'
    const target = isFlight ? null : current.board.find(item => item.slot === slot)
    const obstacle = isFlight && current.board.includes(slot)
    button.dataset.playable = String(isFlight || !!(target && !target.hitBy))
    button.classList.toggle('target', !!target)
    button.classList.toggle('decoy', target?.value < 0)
    button.classList.toggle('bonus', target?.value === 2)
    button.classList.toggle('cleared', !!target?.hitBy)
    button.classList.toggle('hit-host', target?.hitBy === 'host')
    button.classList.toggle('hit-guest', target?.hitBy === 'guest')
    button.classList.toggle('blocked', obstacle)
    button.classList.toggle('host-lane', isFlight && current.lanes.host === slot)
    button.classList.toggle('guest-lane', isFlight && current.lanes.guest === slot)
    const label = isFlight ? (obstacle ? 'препятствие' : 'свободен') : targetLabel(target)
    button.setAttribute('aria-label', (isFlight ? 'Коридор ' : 'Цель ') + (slot + 1) + ' · ' + label)
    if (isFlight) button.setAttribute('aria-pressed', String(current.acted.includes(player) && current.lanes[player] === slot))
  }
}

function targetLabel(target) {
  if (target?.hitBy) return 'поражена'
  if (!target) return 'пусто'
  if (target.value < 0) return 'ложная'
  if (target.value === 2) return 'бонусная'
  return 'активна'
}

function animate() {
  if (!current || current.finished) return
  const now = syncedNow + performance.now() - syncedAt
  const left = current.waveEndsAt - now
  const progress = Math.max(0, Math.min(1, 1 - left / current.waveMs))
  const started = now >= current.startsAt
  byId('arcade-clock').textContent = started
    ? Math.max(0, (current.endsAt - now) / 1000).toFixed(1) + ' с'
    : 'Старт через ' + Math.ceil((current.startsAt - now) / 1000)
  byId('arcade-timer-bar').style.width = (left > 0 ? (1 - progress) * 100 : 0) + '%'
  board.style.setProperty('--travel', progress.toFixed(3))
  board.classList.toggle('in-range', progress >= 0.5)
  const canPlay = active && started && left > 0 && (current.kind !== 'slash' || progress >= 0.5)
  for (const button of board.children) {
    const disabled = !canPlay || button.dataset.playable !== 'true'
    if (button.disabled !== disabled) button.disabled = disabled
  }
}

function perform(slot) {
  if (board.children[slot]?.disabled !== false || performance.now() - lastInput < 105) return
  lastInput = performance.now()
  send.arcade(current.wave, slot)
}

function paintChess() {
  const game = current.chess
  const ownSide = current.colors?.white === player ? 'w' : 'b'
  const order = ownSide === 'w' ? [...Array(64).keys()] : [...Array(64).keys()].reverse()
  const legal = chessSelected === null ? [] : chessLegalMoves(game, chessSelected)
  board.className = 'arcade-board chess-board'
  board.replaceChildren(...order.map(index => {
    const piece = game.board[index]
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'chess-cell ' + ((Math.floor(index / 8) + index % 8) % 2 ? 'dark' : 'light')
    if (index === chessSelected) button.classList.add('selected-square')
    if (legal.some(move => move.to === index)) button.classList.add(piece ? 'capture-square' : 'move-square')
    button.textContent = piece ? chessGlyph[piece] : ''
    button.setAttribute('aria-label', 'Клетка ' + String.fromCharCode(97 + index % 8) + (8 - Math.floor(index / 8)))
    button.disabled = !active || game.finished
    button.onclick = () => {
      const moves = legal.filter(move => move.to === index)
      if (moves.length) {
        let promotion
        if (moves.some(move => move.promotion)) promotion = prompt('Превратить пешку: Ф, Л, С или К', 'Ф')
        const map = { 'Ф':'Q', 'Л':'R', 'С':'B', 'К':'N' }
        send.chess(chessSelected, index, map[String(promotion || 'Ф').toUpperCase()] || 'Q')
        chessSelected = null
      } else if (piece && (piece === piece.toUpperCase() ? 'w' : 'b') === ownSide && game.turn === ownSide) chessSelected = index
      else chessSelected = null
      paintChess()
    }
    return button
  }))
  byId('arcade-wave').textContent = ownSide === 'w' ? 'Вы играете белыми' : 'Вы играете чёрными'
  byId('arcade-clock').textContent = game.status
  byId('arcade-result').hidden = !game.finished
  byId('arcade-result').textContent = game.finished ? game.status : ''
}

function paintCheckers() {
  const game = current.checkers
  const ownSide = current.colors?.white === player ? 'w' : 'b'
  const order = ownSide === 'w' ? [...Array(64).keys()] : [...Array(64).keys()].reverse()
  if (game.forced !== null) checkersSelected = game.forced
  const legal = checkersSelected === null ? [] : checkersLegalMoves(game, checkersSelected)
  board.className = 'arcade-board chess-board checkers-board'
  board.replaceChildren(...order.map(index => {
    const piece = game.board[index]
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'chess-cell ' + ((Math.floor(index / 8) + index % 8) % 2 ? 'dark' : 'light')
    if (index === checkersSelected) button.classList.add('selected-square')
    if (legal.some(move => move.to === index)) button.classList.add('move-square')
    if (piece) {
      const disc = document.createElement('span')
      disc.className = `checker-piece ${piece.toLowerCase()==='w'?'white-checker':'black-checker'}${piece===piece.toUpperCase()?' king-checker':''}`
      disc.textContent = piece === piece.toUpperCase() ? '★' : ''
      button.append(disc)
    }
    button.setAttribute('aria-label', `Поле ${index + 1}${piece ? ', ' + (piece.toLowerCase()==='w'?'белая':'чёрная') + (piece===piece.toUpperCase()?' дамка':' шашка') : ''}`)
    button.disabled = !active || game.finished
    button.onclick = () => {
      const move = legal.find(candidate => candidate.to === index)
      if (move) { send.checkers(checkersSelected, index); checkersSelected = null }
      else if (piece && piece.toLowerCase() === ownSide && game.turn === ownSide && checkersLegalMoves(game, index).length) checkersSelected = index
      else checkersSelected = null
      paintCheckers()
    }
    return button
  }))
  byId('arcade-wave').textContent = ownSide === 'w' ? 'Вы играете белыми' : 'Вы играете чёрными'
  byId('arcade-clock').textContent = game.status
  byId('arcade-result').hidden = !game.finished
  byId('arcade-result').textContent = game.finished ? game.status : ''
}

function paintTicTacToe() {
  const game = current.ticTacToe
  const ownSymbol = current.symbols?.X === player ? 'X' : 'O'
  board.className = 'arcade-board tic-tac-toe-board'
  board.replaceChildren(...game.board.map((symbol, index) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = `tic-tac-toe-cell${symbol ? ' symbol-' + symbol.toLowerCase() : ''}${game.winLine?.includes(index) ? ' winning-cell' : ''}`
    button.textContent = symbol || ''
    button.setAttribute('aria-label', `Клетка ${index + 1}${symbol ? ', ' + symbol : ', свободна'}`)
    button.disabled = !active || game.finished || game.turn !== ownSymbol || !!symbol
    button.onclick = () => send.ticTacToe(index)
    return button
  }))
  byId('arcade-wave').textContent = `Ваш символ — ${ownSymbol}`
  byId('arcade-clock').textContent = game.status
  byId('arcade-result').hidden = !game.finished
  byId('arcade-result').textContent = game.finished ? game.status : ''
}

function paintBackgammon() {
  const game=current.backgammon,ownSide=current.colors?.white===player?'w':'b'
  if(game.bar[ownSide])backgammonSelected='bar'
  const legal=backgammonSelected===null?[]:backgammonLegalMoves(game).filter(move=>move.from===backgammonSelected)
  const pointOrder=ownSide==='w'?[...Array(12).keys()].map(i=>12+i).concat([...Array(12).keys()].map(i=>11-i)):[...Array(12).keys()].map(i=>11-i).concat([...Array(12).keys()].map(i=>12+i))
  board.className='arcade-board backgammon-board'
  const toolbar=document.createElement('div');toolbar.className='backgammon-toolbar'
  const roll=document.createElement('button');roll.className='secondary';roll.textContent=game.dice.length?`Кубики: ${game.dice.join(' · ')}`:'Бросить кубики';roll.disabled=!active||game.finished||game.turn!==ownSide||!!game.dice.length;roll.onclick=()=>send.backgammonRoll()
  toolbar.append(roll,document.createTextNode(`Бар: ${game.bar.w} / ${game.bar.b} · Снято: ${game.off.w} / ${game.off.b}`))
  const points=document.createElement('div');points.className='backgammon-points'
  for(const [position,index] of pointOrder.entries()){
    const count=game.points[index],side=count>0?'w':count<0?'b':null,button=document.createElement('button')
    button.className=`backgammon-point ${position<12?'top-point':'bottom-point'}${backgammonSelected===index?' selected-point':''}${legal.some(move=>move.to===index)?' legal-point':''}`
    button.innerHTML=count?`<span class="backgammon-stack ${side==='w'?'white-stack':'black-stack'}">${Math.abs(count)}</span>`:''
    button.setAttribute('aria-label',`Пункт ${index+1}, ${Math.abs(count)} шашек`)
    button.onclick=()=>{
      const move=legal.find(item=>item.to===index)
      if(move){send.backgammonMove(backgammonSelected,index,move.die);backgammonSelected=null}
      else if(side===ownSide&&game.turn===ownSide&&game.dice.length&&!game.bar[ownSide])backgammonSelected=index
      else backgammonSelected=null
      paintBackgammon()
    };points.append(button)
  }
  const off=document.createElement('button');off.className='backgammon-off';off.textContent='Снять шашку';off.disabled=!legal.some(move=>move.to==='off');off.onclick=()=>{const move=legal.find(item=>item.to==='off');if(move)send.backgammonMove(backgammonSelected,'off',move.die)}
  board.append(toolbar,points,off)
  byId('arcade-wave').textContent=ownSide==='w'?'Вы играете белыми':'Вы играете чёрными';byId('arcade-clock').textContent=game.status
  byId('arcade-result').hidden=!game.finished;byId('arcade-result').textContent=game.finished?game.status:''
}

export function showArcade(snapshot, role, connected, action) {
  const changed = launch !== snapshot.launch?.id || current?.wave !== snapshot.round?.wave
  const finished = snapshot.round?.finished
  const endNow = finished && (!current?.finished || changed)
  current = snapshot.round
  launch = snapshot.launch?.id
  player = role
  active = connected
  send = action
  byId('arcade').hidden = !current
  byId('arcade-result').hidden = !finished
  if (!current) return
  const chess = current.kind === 'chess'
  const checkers = current.kind === 'checkers'
  const ticTacToe = current.kind === 'tic-tac-toe'
  const backgammon = current.kind === 'backgammon'
  const boardGame = chess || checkers || ticTacToe || backgammon
  byId('arcade-timer-bar').parentElement.hidden = boardGame
  byId('arcade-host').parentElement.parentElement.hidden = boardGame
  if (chess) {
    if (launch !== snapshot.launch?.id) chessSelected = null
    paintChess()
    return
  }
  if (checkers) {
    paintCheckers()
    return
  }
  if (ticTacToe) {
    paintTicTacToe()
    return
  }
  if (backgammon) {
    paintBackgammon()
    return
  }
  if (previousState !== snapshot) {
    previousState = snapshot
    syncedNow = snapshot.serverTime
    syncedAt = performance.now()
  }
  const teamScore = current.scores.host + current.scores.guest
  byId('arcade-wave').textContent = 'Волна ' + (current.wave + 1) + ' из ' + current.waves
  byId('arcade-host').textContent = current.scores.host
  byId('arcade-guest').textContent = current.scores.guest
  byId('arcade-goal').textContent = 'Команда ' + teamScore + ' / ' + current.goal
  if (finished) {
    byId('arcade-clock').textContent = 'Раунд завершён'
    byId('arcade-timer-bar').style.width = '0%'
    for (const button of board.children) button.disabled = true
    if (endNow || !byId('arcade-result').textContent) {
      byId('arcade-result').textContent = teamScore >= current.goal
        ? 'Цель выполнена! Командный счёт ' + teamScore + '.'
        : 'Командный счёт ' + teamScore + ' из ' + current.goal + '.'
    }
    if (changed) paintBoard(changed)
    for (const button of board.children) button.disabled = true
    return
  }
  paintBoard(changed)
  animate()
}

window.addEventListener('keydown', event => {
  if (!current || current.finished || event.repeat || event.metaKey || event.ctrlKey || event.altKey ||
      event.target.closest('input, textarea, select, [contenteditable]') || !/^[1-9]$/.test(event.key)) return
  perform(Number(event.key) - 1)
})
setInterval(animate, 50)
