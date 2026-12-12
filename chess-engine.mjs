const files = 'abcdefgh'
const color = piece => piece && (piece === piece.toUpperCase() ? 'w' : 'b')
const enemy = side => side === 'w' ? 'b' : 'w'
const row = index => Math.floor(index / 8)
const col = index => index % 8
const inside = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8

export function createChessGame() {
  return {
    board: [...'rnbqkbnr', ...'pppppppp', ...Array(32).fill(null), ...'PPPPPPPP', ...'RNBQKBNR'],
    turn: 'w', castle: 'KQkq', ep: null, halfmove: 0, fullmove: 1,
    history: [], repetitions: {}, status: 'Ход белых', finished: false,
  }
}

function attacked(game, target, by) {
  const tr = row(target), tc = col(target)
  const pawnRow = tr + (by === 'w' ? 1 : -1)
  for (const dc of [-1, 1]) if (inside(pawnRow, tc + dc) && game.board[pawnRow * 8 + tc + dc] === (by === 'w' ? 'P' : 'p')) return true
  for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
    const r = tr + dr, c = tc + dc
    if (inside(r, c) && game.board[r * 8 + c] === (by === 'w' ? 'N' : 'n')) return true
  }
  for (const [dr, dc, types] of [[-1,0,'RQ'],[1,0,'RQ'],[0,-1,'RQ'],[0,1,'RQ'],[-1,-1,'BQ'],[-1,1,'BQ'],[1,-1,'BQ'],[1,1,'BQ']]) {
    let r = tr + dr, c = tc + dc
    while (inside(r, c)) {
      const piece = game.board[r * 8 + c]
      if (piece) { if (color(piece) === by && types.includes(piece.toUpperCase())) return true; break }
      r += dr; c += dc
    }
  }
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (dr || dc) {
    const r = tr + dr, c = tc + dc
    if (inside(r, c) && game.board[r * 8 + c] === (by === 'w' ? 'K' : 'k')) return true
  }
  return false
}

export function chessInCheck(game, side = game.turn) {
  return attacked(game, game.board.indexOf(side === 'w' ? 'K' : 'k'), enemy(side))
}

function pseudo(game, from) {
  const piece = game.board[from], side = color(piece), r = row(from), c = col(from), moves = []
  if (!piece) return moves
  const add = (to, extra = {}) => {
    const target = game.board[to]
    if (!target || (color(target) !== side && target.toUpperCase() !== 'K')) moves.push({ from, to, ...extra })
  }
  if (piece.toUpperCase() === 'P') {
    const dir = side === 'w' ? -1 : 1, start = side === 'w' ? 6 : 1, end = side === 'w' ? 0 : 7
    const one = (r + dir) * 8 + c
    if (inside(r + dir, c) && !game.board[one]) {
      if (r + dir === end) for (const p of 'QRBN') add(one, { promotion: side === 'w' ? p : p.toLowerCase() })
      else add(one)
      if (r === start && !game.board[(r + 2 * dir) * 8 + c]) add((r + 2 * dir) * 8 + c, { double: true })
    }
    for (const dc of [-1, 1]) if (inside(r + dir, c + dc)) {
      const to = (r + dir) * 8 + c + dc, target = game.board[to]
      if (target && color(target) !== side && target.toUpperCase() !== 'K') {
        if (r + dir === end) for (const p of 'QRBN') add(to, { promotion: side === 'w' ? p : p.toLowerCase() })
        else add(to)
      } else if (to === game.ep) add(to, { enPassant: true })
    }
  } else if (piece.toUpperCase() === 'N') {
    for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) if (inside(r+dr,c+dc)) add((r+dr)*8+c+dc)
  } else if ('BRQ'.includes(piece.toUpperCase())) {
    const dirs = []
    if ('RQ'.includes(piece.toUpperCase())) dirs.push([-1,0],[1,0],[0,-1],[0,1])
    if ('BQ'.includes(piece.toUpperCase())) dirs.push([-1,-1],[-1,1],[1,-1],[1,1])
    for (const [dr, dc] of dirs) { let rr=r+dr,cc=c+dc; while(inside(rr,cc)){const to=rr*8+cc;if(game.board[to]){add(to);break}add(to);rr+=dr;cc+=dc} }
  } else {
    for (let dr=-1;dr<=1;dr++) for(let dc=-1;dc<=1;dc++) if((dr||dc)&&inside(r+dr,c+dc)) add((r+dr)*8+c+dc)
    const back=side==='w'?7:0, foe=enemy(side)
    if(from===back*8+4&&!chessInCheck(game,side)){
      if(game.castle.includes(side==='w'?'K':'k')&&game.board[back*8+7]===(side==='w'?'R':'r')&&!game.board[back*8+5]&&!game.board[back*8+6]&&!attacked(game,back*8+5,foe)&&!attacked(game,back*8+6,foe))add(back*8+6,{castle:'K'})
      if(game.castle.includes(side==='w'?'Q':'q')&&game.board[back*8]===(side==='w'?'R':'r')&&!game.board[back*8+1]&&!game.board[back*8+2]&&!game.board[back*8+3]&&!attacked(game,back*8+3,foe)&&!attacked(game,back*8+2,foe))add(back*8+2,{castle:'Q'})
    }
  }
  return moves
}

function moveUnchecked(game, move) {
  const next = { ...game, board: [...game.board], history: [...game.history], repetitions: { ...game.repetitions } }
  const piece = next.board[move.from], side = color(piece)
  let captured = next.board[move.to]
  next.board[move.from] = null
  if (move.enPassant) { const at = move.to + (side === 'w' ? 8 : -8); captured = next.board[at]; next.board[at] = null }
  next.board[move.to] = move.promotion || piece
  if (move.castle) { const back=side==='w'?7:0,rf=back*8+(move.castle==='K'?7:0),rt=back*8+(move.castle==='K'?5:3);next.board[rt]=next.board[rf];next.board[rf]=null }
  const remove = rights => { for (const right of rights) next.castle = next.castle.replace(right, '') }
  if(piece==='K')remove('KQ');if(piece==='k')remove('kq')
  if(move.from===56||move.to===56)remove('Q');if(move.from===63||move.to===63)remove('K')
  if(move.from===0||move.to===0)remove('q');if(move.from===7||move.to===7)remove('k')
  next.ep = move.double ? (move.from + move.to) / 2 : null
  next.halfmove = piece.toUpperCase()==='P'||captured ? 0 : next.halfmove+1
  if(side==='b')next.fullmove++
  next.turn=enemy(side)
  return next
}

export function chessLegalMoves(game, from = null) {
  const moves = []
  for(let i=0;i<64;i++) if(color(game.board[i])===game.turn&&(from===null||from===i)) for(const move of pseudo(game,i)) {
    if(!chessInCheck(moveUnchecked(game,move),game.turn))moves.push(move)
  }
  return moves
}

function key(game){return game.board.map(p=>p||'.').join('')+' '+game.turn+' '+(game.castle||'-')+' '+(game.ep??'-')}
function square(index){return files[col(index)]+(8-row(index))}
function insufficient(game){const pieces=game.board.map((p,i)=>({p,i})).filter(x=>x.p&&x.p.toUpperCase()!=='K');if(!pieces.length)return true;if(pieces.some(x=>'PQR'.includes(x.p.toUpperCase())))return false;if(pieces.length===1)return true;if(pieces.every(x=>x.p.toUpperCase()==='B'))return new Set(pieces.map(x=>(row(x.i)+col(x.i))%2)).size===1;return pieces.length===2&&pieces.every(x=>x.p.toUpperCase()==='N')&&new Set(pieces.map(x=>color(x.p))).size===1}

export function playChessMove(game, side, from, to, promotion) {
  if (game.finished || game.turn !== side || !Number.isInteger(from) || !Number.isInteger(to)) return null
  const move = chessLegalMoves(game, from).find(candidate => candidate.to === to && (!candidate.promotion || candidate.promotion.toUpperCase() === String(promotion || 'Q').toUpperCase()))
  if (!move) return null
  let next = moveUnchecked(game, move)
  const piece = game.board[from], capture = !!game.board[to] || move.enPassant
  next.history.push((piece.toUpperCase()==='P'?(capture?files[col(from)]+'×':''):piece.toUpperCase())+square(to)+(move.promotion?'='+move.promotion.toUpperCase():''))
  const position=key(next);next.repetitions[position]=(next.repetitions[position]||0)+1
  const replies=chessLegalMoves(next),check=chessInCheck(next),repeat=next.repetitions[position]
  if(!replies.length){next.finished=true;next.status=check?`Мат. Победили ${side==='w'?'белые':'чёрные'}.`:'Пат. Ничья.'}
  else if(insufficient(next)){next.finished=true;next.status='Ничья: недостаточно материала.'}
  else if(next.halfmove>=150||repeat>=5){next.finished=true;next.status='Ничья по правилам партии.'}
  else next.status=(check?'Шах. ':'')+`Ход ${next.turn==='w'?'белых':'чёрных'}`
  return next
}
