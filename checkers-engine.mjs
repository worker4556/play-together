const row = index => Math.floor(index / 8)
const col = index => index % 8
const inside = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8
const sideOf = piece => piece?.toLowerCase()
const enemy = side => side === 'w' ? 'b' : 'w'
const directions = [[-1,-1],[-1,1],[1,-1],[1,1]]

export function createCheckersGame() {
  const board = Array(64).fill(null)
  for (let i = 0; i < 64; i++) {
    if ((row(i) + col(i)) % 2 === 0) continue
    if (row(i) < 3) board[i] = 'b'
    if (row(i) > 4) board[i] = 'w'
  }
  return { board, turn: 'w', forced: null, history: [], halfmove: 0, repetitions: {}, status: 'Ход белых', finished: false }
}

function capturesFrom(game, from) {
  const piece = game.board[from], side = sideOf(piece), result = []
  if (!piece) return result
  const king = piece === piece.toUpperCase()
  for (const [dr, dc] of directions) {
    if (!king) {
      const mr=row(from)+dr,mc=col(from)+dc,tr=row(from)+dr*2,tc=col(from)+dc*2
      if (inside(tr,tc) && game.board[mr*8+mc] && sideOf(game.board[mr*8+mc])===enemy(side) && !game.board[tr*8+tc]) result.push({from,to:tr*8+tc,capture:mr*8+mc})
      continue
    }
    let r=row(from)+dr,c=col(from)+dc,captured=null
    while(inside(r,c)){
      const at=r*8+c,p=game.board[at]
      if(!p){if(captured!==null)result.push({from,to:at,capture:captured});r+=dr;c+=dc;continue}
      if(sideOf(p)===side||captured!==null)break
      captured=at;r+=dr;c+=dc
    }
  }
  return result
}

export function checkersLegalMoves(game, from = null) {
  if (game.finished) return []
  const sources = game.forced === null ? [...Array(64).keys()] : [game.forced]
  const captures = sources.flatMap(index => sideOf(game.board[index])===game.turn ? capturesFrom(game,index) : [])
  if (captures.length) return from === null ? captures : captures.filter(move => move.from === from)
  if (game.forced !== null) return []
  const moves=[]
  for(let i=0;i<64;i++){
    const piece=game.board[i]
    if(sideOf(piece)!==game.turn)continue
    const king=piece===piece.toUpperCase()
    for(const [dr,dc] of directions){
      if(!king&&dr!==(game.turn==='w'?-1:1))continue
      let r=row(i)+dr,c=col(i)+dc
      while(inside(r,c)&&!game.board[r*8+c]){moves.push({from:i,to:r*8+c});if(!king)break;r+=dr;c+=dc}
    }
  }
  return from === null ? moves : moves.filter(move => move.from === from)
}

function positionKey(game){return game.board.map(p=>p||'.').join('')+' '+game.turn+' '+(game.forced??'-')}

export function playCheckersMove(game, side, from, to) {
  if(game.finished||game.turn!==side||!Number.isInteger(from)||!Number.isInteger(to))return null
  const move=checkersLegalMoves(game,from).find(candidate=>candidate.to===to)
  if(!move)return null
  const next={...game,board:[...game.board],history:[...game.history],repetitions:{...game.repetitions}}
  let piece=next.board[from]
  next.board[from]=null
  if(move.capture!==undefined)next.board[move.capture]=null
  if(piece==='w'&&row(to)===0)piece='W'
  if(piece==='b'&&row(to)===7)piece='B'
  next.board[to]=piece
  next.halfmove=move.capture!==undefined?0:next.halfmove+1
  next.history.push({from,to,capture:move.capture??null})
  const more=move.capture!==undefined?capturesFrom(next,to):[]
  if(more.length)next.forced=to
  else{next.forced=null;next.turn=enemy(side)}
  const key=positionKey(next);next.repetitions[key]=(next.repetitions[key]||0)+1
  const legal=checkersLegalMoves(next)
  if(!next.board.some(p=>sideOf(p)===next.turn)||!legal.length){next.finished=true;next.status=`Победили ${side==='w'?'белые':'чёрные'}.`}
  else if(next.halfmove>=80||next.repetitions[key]>=3){next.finished=true;next.status='Ничья.'}
  else if(next.forced!==null)next.status='Продолжите взятие этой шашкой'
  else next.status=`Ход ${next.turn==='w'?'белых':'чёрных'}`
  return next
}
