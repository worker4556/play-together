import { chessLegalMoves } from '/chess-engine.js'
import { checkersLegalMoves } from '/checkers-engine.js'
import { backgammonLegalMoves } from '/backgammon-engine.js'
import { carcassonneLegalPlacements } from '/carcassonne-engine.js'

const byId = id => document.getElementById(id)
const board = byId('arcade-board')
let current
let launch
let player
let names = {}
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
  if (!current || current.finished || current.sport || !Number.isFinite(current.waveEndsAt)) return
  const now = current.pausedAt ?? (syncedNow + performance.now() - syncedAt)
  const left = current.waveEndsAt - now
  const progress = Math.max(0, Math.min(1, 1 - left / current.waveMs))
  const started = now >= current.startsAt
  byId('arcade-clock').textContent = current.pausedAt != null ? 'Пауза · ждём игрока' : started
    ? Math.max(0, (current.endsAt - now) / 1000).toFixed(1) + ' с'
    : 'Старт через ' + Math.ceil((current.startsAt - now) / 1000)
  byId('arcade-timer-bar').style.width = (left > 0 ? (1 - progress) * 100 : 0) + '%'
  board.style.setProperty('--travel', progress.toFixed(3))
  board.classList.toggle('in-range', progress >= 0.5)
  const canPlay = active && current.pausedAt == null && started && left > 0 && (current.kind !== 'slash' || progress >= 0.5)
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

const unoLabel={skip:'⊘',reverse:'↺',draw2:'+2',wild:'W',wild4:'+4'}
function paintUno(){
  const game=current.uno,isTurn=game.turn===player
  board.className='arcade-board uno-board'
  const top=document.createElement('div');top.className='uno-top'
  top.innerHTML=`<div class="uno-opponent">Карты соперника <strong>${game.opponentCount}</strong></div><div class="uno-discard"></div>`
  const card=game.discard.at(-1),discard=top.querySelector('.uno-discard');discard.className+=` uno-card ${card.color||'wild'}`;discard.textContent=unoLabel[card.value]||card.value
  const controls=document.createElement('div');controls.className='uno-controls'
  if(game.phase==='wild4'&&game.pendingWild4?.challenger===player){
    const accept=document.createElement('button'),challenge=document.createElement('button');accept.className=challenge.className='secondary';accept.textContent='Принять +4';challenge.textContent='Оспорить +4';accept.onclick=()=>send.uno({kind:'wild4',challenge:false});challenge.onclick=()=>send.uno({kind:'wild4',challenge:true});controls.append(accept,challenge)
  }else{
    const draw=document.createElement('button');draw.className='secondary';draw.textContent=game.phase==='drawn'?'Оставить карту':'Взять карту';draw.disabled=!active||!isTurn||!['play','drawn'].includes(game.phase);draw.onclick=()=>send.uno({kind:game.phase==='drawn'?'keep':'draw'})
    const declare=document.createElement('button');declare.className='uno-button';declare.textContent='UNO!';declare.disabled=!active||!isTurn||game.hand.length!==2||game.unoDeclared[player];declare.onclick=()=>send.uno({kind:'declare'});controls.append(draw,declare)
  }
  const hand=document.createElement('div');hand.className='uno-hand'
  game.hand.forEach((item,index)=>{const button=document.createElement('button'),last=game.discard.at(-1),matches=!item.color||item.color===game.currentColor||item.value===last.value,drawnAllowed=game.phase!=='drawn'||item.id===game.drawnCardId;button.className=`uno-card ${item.color||'wild'}${item.id===game.drawnCardId?' drawn-card':''}`;button.textContent=unoLabel[item.value]||item.value;button.disabled=!active||!isTurn||!['play','drawn'].includes(game.phase)||!matches||!drawnAllowed;button.onclick=()=>{let color;if(!item.color){color=prompt('Выберите цвет: красный, жёлтый, зелёный или синий','красный');color=({красный:'red',жёлтый:'yellow',зелёный:'green',синий:'blue',red:'red',yellow:'yellow',green:'green',blue:'blue'})[String(color||'').toLowerCase()];if(!color)return}send.uno({kind:'play',index,color})};hand.append(button)})
  board.append(top,controls,hand)
  byId('arcade-wave').textContent=`Цвет: ${{red:'красный',yellow:'жёлтый',green:'зелёный',blue:'синий'}[game.currentColor]}`;byId('arcade-clock').textContent=game.status
  byId('arcade-result').hidden=!game.finished;byId('arcade-result').textContent=game.finished?game.status:''
}

function seaGrid(values,own,click){const grid=document.createElement('div');grid.className='sea-grid';values.forEach((value,index)=>{const cell=document.createElement('button');cell.className=`sea-cell ${value===1&&own?'ship':value===2?'miss':value===3?'hit':''}`;cell.setAttribute('aria-label',`Клетка ${String.fromCharCode('А'.charCodeAt(0)+index%10)}${Math.floor(index/10)+1}`);cell.disabled=own||value===2||value===3;cell.onclick=()=>click(index);grid.append(cell)});return grid}
function paintSeaBattle(){
  const game=current.seaBattle,isTurn=game.turn===player
  board.className='arcade-board sea-battle-board'
  const controls=document.createElement('div');controls.className='sea-controls'
  if(game.phase==='placement'){
    const reroll=document.createElement('button'),ready=document.createElement('button');reroll.className=ready.className='secondary';reroll.textContent='Расставить заново';ready.textContent=game.ownReady?'Флот готов':'Готов к бою';reroll.disabled=!active||game.ownReady;ready.disabled=!active||game.ownReady;reroll.onclick=()=>send.seaBattle({kind:'reroll'});ready.onclick=()=>send.seaBattle({kind:'ready'});controls.append(reroll,ready)
  }
  const fields=document.createElement('div');fields.className='sea-fields'
  const own=document.createElement('section'),enemy=document.createElement('section');own.innerHTML='<h3>Ваш флот</h3>';enemy.innerHTML='<h3>Поле соперника</h3>';own.append(seaGrid(game.ownBoard,true,()=>{}));enemy.append(seaGrid(game.enemyBoard,false,cell=>{if(active&&game.phase==='battle'&&isTurn)send.seaBattle({kind:'fire',cell})}));fields.append(own,enemy);board.append(controls,fields)
  byId('arcade-wave').textContent=game.phase==='placement'?`Флот друга: ${game.enemyReady?'готов':'расставляется'}`:(isTurn?'Ваш ход':'Ход соперника');byId('arcade-clock').textContent=game.status
  byId('arcade-result').hidden=!game.finished;byId('arcade-result').textContent=game.finished?game.status:''
}

const terrainMark={city:'Г',road:'Д',field:'·'}
function carcassonneTile(tile,rotation){const node=document.createElement('span'),edges=tile.edges.map((_,i)=>tile.edges[(i-rotation+4)%4]);node.className=`carcassonne-tile center-${tile.center}`;node.innerHTML=`<i class="north ${edges[0]}">${terrainMark[edges[0]]}</i><i class="east ${edges[1]}">${terrainMark[edges[1]]}</i><i class="south ${edges[2]}">${terrainMark[edges[2]]}</i><i class="west ${edges[3]}">${terrainMark[edges[3]]}</i><b>${tile.center==='monastery'?'⌂':''}</b>`;return node}
function paintCarcassonne(){
  const game=current.carcassonne,isTurn=game.turn===player,legal=carcassonneLegalPlacements(game)
  board.className='arcade-board carcassonne-board'
  const toolbar=document.createElement('div');toolbar.className='carcassonne-toolbar'
  const preview=document.createElement('div');preview.className='carcassonne-preview';if(game.currentTile)preview.append(carcassonneTile(game.currentTile,game.rotation));preview.append(document.createTextNode(game.currentTile?.name||'Колода закончилась'))
  const rotate=document.createElement('button');rotate.className='secondary';rotate.textContent='Повернуть ↻';rotate.disabled=!active||!isTurn||game.finished;rotate.onclick=()=>send.carcassonne({kind:'rotate'});toolbar.append(preview,rotate,document.createTextNode(`Ведущий ${game.scores.host} · Друг ${game.scores.guest} · В колоде ${game.deckCount}`))
  const map=document.createElement('div');map.className='carcassonne-map';const placed=new Map(game.board.map(item=>[`${item.x},${item.y}`,item]))
  for(let y=0;y<9;y++)for(let x=0;x<9;x++){const cell=document.createElement('button'),item=placed.get(`${x},${y}`),allowed=legal.some(place=>place.x===x&&place.y===y);cell.className=`carcassonne-cell${allowed?' legal-tile':''}`;cell.disabled=!active||!isTurn||!allowed;if(item)cell.append(carcassonneTile(item.tile,item.rotation));cell.onclick=()=>send.carcassonne({kind:'place',x,y});map.append(cell)}
  board.append(toolbar,map);byId('arcade-wave').textContent=isTurn?'Ваш ход':'Ход соперника';byId('arcade-clock').textContent=game.status;byId('arcade-result').hidden=!game.finished;byId('arcade-result').textContent=game.finished?game.status:''
}

function paintBilliards() {
  board.className = 'arcade-board'
  const table = document.createElement('canvas')
  table.width = 800
  table.height = 400
  table.style.width = '100%'
  const ctx = table.getContext('2d')
  const cue = current.balls[0]
  const enabled = active && !current.finished && current.turn === player
  const aim = document.createElement('input')
  aim.type = 'range'; aim.min = '-180'; aim.max = '180'; aim.value = '0'
  aim.setAttribute('aria-label', 'Угол удара')
  const power = document.createElement('input')
  power.type = 'range'; power.min = '10'; power.max = '100'; power.value = '65'
  power.setAttribute('aria-label', 'Сила удара')
  const angle = () => Number(aim.value) * Math.PI / 180
  function draw() {
    ctx.fillStyle = '#205c45'
    ctx.fillRect(0, 0, 800, 400)
    for (const x of [0, 400, 800]) for (const y of [0, 400]) {
      ctx.beginPath(); ctx.arc(x, y, 18, 0, Math.PI * 2)
      ctx.fillStyle = '#131916'; ctx.fill()
    }
    if (enabled) {
      ctx.beginPath(); ctx.moveTo(cue.x * 800, cue.y * 800)
      ctx.lineTo(cue.x * 800 + Math.cos(angle()) * 90, cue.y * 800 + Math.sin(angle()) * 90)
      ctx.strokeStyle = '#fff'; ctx.stroke()
    }
    current.balls.forEach((ball, index) => {
      if (!ball) return
      ctx.beginPath(); ctx.arc(ball.x * 800, ball.y * 800, 9.6, 0, Math.PI * 2)
      ctx.fillStyle = index ? ['#efbb53', '#bd493d', '#6294da'][index % 3] : '#fff'
      ctx.fill()
    })
  }
  aim.oninput = draw
  table.onclick = event => {
    if (!enabled) return
    const rect = table.getBoundingClientRect()
    aim.value = String(Math.atan2((event.clientY - rect.top) / rect.height * .5 - cue.y, (event.clientX - rect.left) / rect.width - cue.x) * 180 / Math.PI)
    draw()
  }
  const hit = document.createElement('button')
  hit.textContent = 'Ударить'
  hit.disabled = power.disabled = aim.disabled = !enabled
  hit.onclick = () => { hit.disabled = true; send.billiards(angle(), Number(power.value) / 100) }
  board.replaceChildren(table, 'Угол', aim, 'Сила удара', power, hit)
  draw()
  const { host, guest } = current.scores
  byId('arcade-wave').textContent = current.finished ? 'Партия завершена' : enabled ? 'Ваш ход' : 'Ход соперника'
  byId('arcade-clock').textContent = `Ведущий ${host} · Друг ${guest}`
  byId('arcade-result').textContent = host > guest ? 'Победил ведущий' : 'Победил друг'
}

const cardSuits = ['♥', '♦', '♣', '♠']
function cardName(card) {
  if (card == null) return '▧'
  const rank = card % 13 + 1
  return ({ 1: 'Т', 11: 'В', 12: 'Д', 13: 'К' }[rank] || rank) + cardSuits[Math.floor(card / 13)]
}

function paintCards() {
  const game = current.cards
  board.className = 'arcade-board cards-board'
  board.replaceChildren()
  function line(label, cards) {
    const text = document.createElement('p')
    text.textContent = label + cards.map(cardName).join('  ')
    board.append(text)
  }
  if (game.hand.length) line('Ваша рука · ', game.hand)
  if (game.top !== undefined) line('Верх сброса · ', [game.top])
  if (game.shown.length) line('Открытые карты · ', game.shown)
  if (game.pairs.length) line('На столе · ', game.pairs.flatMap(pair => pair.cover === undefined ? [pair.attack] : [pair.attack, pair.cover]))
  if (game.trump !== null) line('Козырь · ' + cardSuits[game.trump], [])
  if (current.kind === 'crazy-eights') line('Текущая масть · ' + cardSuits[game.chosenSuit], [])
  if (game.total !== undefined) line((game.dealer === player ? 'Вы — дилер' : 'Вы — игрок') + ' · Очки: ' + game.total, [])
  if (game.ownCount !== undefined) line('Ваши карты · ' + game.ownCount, [])
  if (game.layout) {
    if (game.layout.foundations) line('Общие стопки · ' + game.layout.foundations.map((n,i) => cardSuits[i] + ' ' + n + '/26').join(' · '), [])
    else line(`Собрано рядов · Вы: ${current.scores[player]}/8 · Друг: ${current.scores[player === 'host' ? 'guest' : 'host']}/8`, [])
    if (game.layout.waste !== undefined) line('Верх запаса · ', [game.layout.waste])
    game.layout.columns.forEach((column, i) => line('Столбец ' + (i + 1) + ' · ', column))
  }
  const controls = document.createElement('div')
  controls.className = 'cards-controls'
  game.actions.forEach((move, index) => {
    const button = document.createElement('button')
    button.className = 'secondary'
    button.textContent = [move.card === undefined ? '' : cardName(move.card), move.label, move.color === undefined ? '' : cardSuits[move.color]].filter(Boolean).join(' ')
    button.disabled = !active
    button.onclick = () => send.cards(index, game.revision)
    controls.append(button)
  })
  board.append(controls)
  byId('arcade-wave').textContent = current.finished ? 'Партия завершена' : game.actions.length ? 'Доступные действия' : 'Ждём друга'
  byId('arcade-clock').textContent = current.kind === 'spider-duel' ? `В запасе: ${game.stockCount}` : `Карт у друга: ${game.opponentCount} · В колоде: ${game.stockCount}`
  byId('arcade-result').textContent = game.winner ? (game.winner === player ? 'Вы победили' : 'Друг победил') : 'Ничья'
}

const boardPainters = {
  chess: paintChess,
  checkers: paintCheckers,
  'tic-tac-toe': paintTicTacToe,
  backgammon: paintBackgammon,
  uno: paintUno,
  'sea-battle': paintSeaBattle,
  carcassonne: paintCarcassonne,
}

let sportCanvas
let scheduledPaint
export function renderSportFrame(round) {
  current = round
  if (scheduledPaint) return
  scheduledPaint = requestAnimationFrame(() => {
    scheduledPaint = null
    if (current?.sport && !current.finished) paintTableSport()
  })
}

function paintTableSport(reset = false) {
  const air = current.kind === 'air-hockey'
  board.className = 'arcade-board'
  if (reset || board.firstChild !== sportCanvas || !sportCanvas) {
    sportCanvas = document.createElement('canvas')
    sportCanvas.width = 800
    sportCanvas.height = 400
    sportCanvas.style.width = '100%'
    sportCanvas.style.touchAction = 'none'
    sportCanvas.tabIndex = 0
    sportCanvas.setAttribute('aria-label', 'Игровой стол. Управление указателем или стрелками.')
    let lastInput = 0
    let target
    let trailing
    const canvas = sportCanvas
    function flush() {
      trailing = null
      if (canvas !== sportCanvas || !active || !current?.sport || current.finished) return
      lastInput = performance.now()
      send.tableSport(target.x, target.y)
    }
    function move(x, y) {
      if (!active || !current?.sport || current.finished) return
      target = { x, y }
      if (trailing) return
      const delay = 33 - (performance.now() - lastInput)
      if (delay > 0) trailing = setTimeout(flush, delay)
      else flush()
    }
    sportCanvas.onpointermove = sportCanvas.onpointerdown = event => {
      const rect = sportCanvas.getBoundingClientRect()
      move((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height)
    }
    sportCanvas.onkeydown = event => {
      if (!current?.sport || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return
      event.preventDefault()
      const { x, y } = target || current.sport.paddles[player]
      move(Math.max(0, Math.min(1, x + (event.key === 'ArrowRight' ? .05 : event.key === 'ArrowLeft' ? -.05 : 0))),
        Math.max(0, Math.min(1, y + (event.key === 'ArrowDown' ? .05 : event.key === 'ArrowUp' ? -.05 : 0))))
    }
    board.replaceChildren(sportCanvas)
  }
  const ctx = sportCanvas.getContext('2d')
  ctx.fillStyle = air ? '#e5f1f5' : '#225c74'
  ctx.fillRect(0, 0, 800, 400)
  ctx.strokeStyle = air ? '#a44755' : '#fff'
  ctx.strokeRect(4, 4, 792, 392)
  ctx.beginPath()
  ctx.moveTo(400, 0); ctx.lineTo(400, 400); ctx.stroke()
  if (air) {
    ctx.fillStyle = '#283d50'
    ctx.fillRect(0, 112, 9, 176); ctx.fillRect(791, 112, 9, 176)
  }
  for (const [role, paddle] of Object.entries(current.sport.paddles)) {
    ctx.fillStyle = role === 'host' ? '#dc584b' : '#267bce'
    if (air) {
      ctx.beginPath(); ctx.arc(paddle.x * 800, paddle.y * 400, 32, 0, Math.PI * 2); ctx.fill()
    } else ctx.fillRect(paddle.x * 800 - 7, paddle.y * 400 - 52, 14, 104)
  }
  const { ball } = current.sport
  ctx.fillStyle = air ? '#182438' : '#fff'
  ctx.beginPath(); ctx.arc(ball.x * 800, ball.y * 400, 10, 0, Math.PI * 2); ctx.fill()
  const { host, guest } = current.scores
  byId('arcade-wave').textContent = player === 'host' ? 'Вы слева' : 'Вы справа'
  byId('arcade-clock').textContent = `${host} : ${guest}`
  byId('arcade-result').textContent = ('Победа · ' + names[host > guest ? 'host' : 'guest']) + ` · ${host} : ${guest}`
}

export function showArcade(snapshot, role, connected, action) {
  const changed = launch !== snapshot.launch?.id || current?.wave !== snapshot.round?.wave
  const finished = snapshot.round?.finished
  const endNow = finished && (!current?.finished || changed)
  current = snapshot.round
  launch = snapshot.launch?.id
  player = role
  names = Object.fromEntries(snapshot.members.map(m => [m.role, m.name]))
  active = connected
  send = action
  byId('arcade').hidden = !current
  byId('arcade-result').hidden = !finished
  if (!current) return

  const painter = boardPainters[current.kind]
  const billiards = Array.isArray(current.balls)
  const boardGame = !!painter || billiards || !!current.cards || !!current.sport
  byId('arcade-timer-bar').parentElement.hidden = boardGame
  byId('arcade-host').parentElement.parentElement.hidden = boardGame
  if (current.sport) {
    paintTableSport(changed)
    return
  }
  if (current.cards) {
    paintCards()
    return
  }
  if (billiards) {
    paintBilliards()
    return
  }
  if (painter) {
    if (current.kind === 'chess' && changed) chessSelected = null
    painter()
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
