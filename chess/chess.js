(() => {
  'use strict'

  const glyph = { K:'♔', Q:'♕', R:'♖', B:'♗', N:'♘', P:'♙', k:'♚', q:'♛', r:'♜', b:'♝', n:'♞', p:'♟' }
  const names = { K:'Кр', Q:'Ф', R:'Л', B:'С', N:'К', P:'', k:'Кр', q:'Ф', r:'Л', b:'С', n:'К', p:'' }
  const files = 'abcdefgh'
  const boardEl = document.querySelector('#board')
  const statusEl = document.querySelector('#status')
  const badgeEl = document.querySelector('#turnBadge')
  const historyEl = document.querySelector('#history')
  const claimEl = document.querySelector('#claimDraw')
  const promotionEl = document.querySelector('#promotion')
  let state, selected = null, legalForSelected = [], snapshots = [], result = null

  const initialBoard = () => [...'rnbqkbnr', ...'pppppppp', ...Array(32).fill(null), ...'PPPPPPPP', ...'RNBQKBNR']
  const freshState = () => ({ board:initialBoard(), turn:'w', castle:'KQkq', ep:null, halfmove:0, fullmove:1, moves:[], captured:[], repetitions:{} })
  const color = p => p && (p === p.toUpperCase() ? 'w' : 'b')
  const enemy = c => c === 'w' ? 'b' : 'w'
  const row = i => Math.floor(i / 8)
  const col = i => i % 8
  const squareName = i => files[col(i)] + (8 - row(i))
  const inside = (r,c) => r >= 0 && r < 8 && c >= 0 && c < 8
  const clone = s => ({ ...s, board:[...s.board], moves:[...s.moves], captured:[...s.captured], repetitions:{...s.repetitions} })
  const positionKey = s => s.board.map(p => p || '.').join('') + ` ${s.turn} ${s.castle || '-'} ${effectiveEp(s) ?? '-'}`

  function effectiveEp(s) {
    if (s.ep == null) return null
    const r = row(s.ep), c = col(s.ep), pawnRow = s.turn === 'w' ? r + 1 : r - 1
    for (const dc of [-1,1]) if (inside(pawnRow,c+dc) && s.board[pawnRow*8+c+dc] === (s.turn === 'w' ? 'P' : 'p')) return s.ep
    return null
  }

  function attacked(s, target, by) {
    const tr = row(target), tc = col(target)
    const pawn = by === 'w' ? 'P' : 'p', pawnRow = tr + (by === 'w' ? 1 : -1)
    for (const dc of [-1,1]) if (inside(pawnRow,tc+dc) && s.board[pawnRow*8+tc+dc] === pawn) return true
    for (const [dr,dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
      const r=tr+dr,c=tc+dc
      if (inside(r,c) && s.board[r*8+c] === (by === 'w' ? 'N' : 'n')) return true
    }
    for (const [dr,dc,types] of [[-1,0,'RQ'],[1,0,'RQ'],[0,-1,'RQ'],[0,1,'RQ'],[-1,-1,'BQ'],[-1,1,'BQ'],[1,-1,'BQ'],[1,1,'BQ']]) {
      let r=tr+dr,c=tc+dc
      while (inside(r,c)) {
        const p=s.board[r*8+c]
        if (p) { if (color(p)===by && types.includes(p.toUpperCase())) return true; break }
        r+=dr;c+=dc
      }
    }
    for (let dr=-1;dr<=1;dr++) for (let dc=-1;dc<=1;dc++) if (dr||dc) {
      const r=tr+dr,c=tc+dc
      if (inside(r,c) && s.board[r*8+c] === (by === 'w' ? 'K' : 'k')) return true
    }
    return false
  }

  function inCheck(s, side=s.turn) {
    const king = s.board.indexOf(side === 'w' ? 'K' : 'k')
    return king >= 0 && attacked(s, king, enemy(side))
  }

  function pseudoMoves(s, from) {
    const p=s.board[from], side=color(p), r=row(from), c=col(from), out=[]
    if (!p) return out
    const add=(to,extra={})=>{ const target=s.board[to]; if (!target || (color(target)!==side && target.toUpperCase()!=='K')) out.push({from,to,...extra}) }
    if (p.toUpperCase()==='P') {
      const dir=side==='w'?-1:1, start=side==='w'?6:1, end=side==='w'?0:7, one=(r+dir)*8+c
      if (inside(r+dir,c) && !s.board[one]) {
        if (r+dir===end) for (const promotion of 'QRBN') add(one,{promotion:side==='w'?promotion:promotion.toLowerCase()})
        else add(one)
        const two=(r+2*dir)*8+c
        if (r===start && !s.board[two]) add(two,{double:true})
      }
      for (const dc of [-1,1]) if (inside(r+dir,c+dc)) {
        const to=(r+dir)*8+c+dc, target=s.board[to]
        if (target && color(target)!==side && target.toUpperCase()!=='K') {
          if (r+dir===end) for (const promotion of 'QRBN') add(to,{promotion:side==='w'?promotion:promotion.toLowerCase()})
          else add(to)
        } else if (to===s.ep) add(to,{enPassant:true})
      }
    } else if (p.toUpperCase()==='N') {
      for (const [dr,dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) if (inside(r+dr,c+dc)) add((r+dr)*8+c+dc)
    } else if ('BRQ'.includes(p.toUpperCase())) {
      const dirs=[]
      if ('RQ'.includes(p.toUpperCase())) dirs.push([-1,0],[1,0],[0,-1],[0,1])
      if ('BQ'.includes(p.toUpperCase())) dirs.push([-1,-1],[-1,1],[1,-1],[1,1])
      for (const [dr,dc] of dirs) { let rr=r+dr,cc=c+dc; while(inside(rr,cc)){ const to=rr*8+cc; if(s.board[to]){add(to);break} add(to);rr+=dr;cc+=dc } }
    } else if (p.toUpperCase()==='K') {
      for(let dr=-1;dr<=1;dr++) for(let dc=-1;dc<=1;dc++) if((dr||dc)&&inside(r+dr,c+dc)) add((r+dr)*8+c+dc)
      const back=side==='w'?7:0, foe=enemy(side)
      if (from===back*8+4 && !inCheck(s,side)) {
        const kingRight=side==='w'?'K':'k', queenRight=side==='w'?'Q':'q'
        if(s.castle.includes(kingRight)&&s.board[back*8+7]===(side==='w'?'R':'r')&&!s.board[back*8+5]&&!s.board[back*8+6]&&!attacked(s,back*8+5,foe)&&!attacked(s,back*8+6,foe)) add(back*8+6,{castle:'K'})
        if(s.castle.includes(queenRight)&&s.board[back*8]===(side==='w'?'R':'r')&&!s.board[back*8+1]&&!s.board[back*8+2]&&!s.board[back*8+3]&&!attacked(s,back*8+3,foe)&&!attacked(s,back*8+2,foe)) add(back*8+2,{castle:'Q'})
      }
    }
    return out
  }

  function applyMove(s, move, record=false) {
    const n=clone(s), piece=n.board[move.from], side=color(piece)
    let captured=n.board[move.to]
    n.board[move.from]=null
    if(move.enPassant){ const cap=move.to+(side==='w'?8:-8);captured=n.board[cap];n.board[cap]=null }
    n.board[move.to]=move.promotion||piece
    if(move.castle){ const back=side==='w'?7:0, rf=back*8+(move.castle==='K'?7:0), rt=back*8+(move.castle==='K'?5:3);n.board[rt]=n.board[rf];n.board[rf]=null }
    const remove = chars => { for(const ch of chars) n.castle=n.castle.replace(ch,'') }
    if(piece==='K')remove('KQ');if(piece==='k')remove('kq')
    if(move.from===56||move.to===56)remove('Q');if(move.from===63||move.to===63)remove('K')
    if(move.from===0||move.to===0)remove('q');if(move.from===7||move.to===7)remove('k')
    n.ep=move.double?(move.from+move.to)/2:null
    n.halfmove=piece.toUpperCase()==='P'||captured?0:n.halfmove+1
    if(side==='b')n.fullmove++
    n.turn=enemy(side)
    if(captured)n.captured.push(captured)
    if(record){ const key=positionKey(n);n.repetitions[key]=(n.repetitions[key]||0)+1 }
    return n
  }

  function legalMoves(s, from=null) {
    const out=[]
    for(let i=0;i<64;i++) if(color(s.board[i])===s.turn && (from==null||i===from)) for(const m of pseudoMoves(s,i)) {
      const next=applyMove(s,m)
      if(!inCheck(next,s.turn))out.push(m)
    }
    return out
  }

  function notation(before, move, after) {
    const piece=before.board[move.from]
    if(move.castle) return move.castle==='K'?'O-O':'O-O-O'
    const capture=!!before.board[move.to]||move.enPassant
    let text=names[piece]
    if(piece.toUpperCase()!=='P') {
      const peers=legalMoves(before).filter(m=>m.to===move.to&&m.from!==move.from&&before.board[m.from]?.toUpperCase()===piece.toUpperCase())
      if(peers.length){ const sameFile=peers.some(m=>col(m.from)===col(move.from)),sameRank=peers.some(m=>row(m.from)===row(move.from));text+=!sameFile?files[col(move.from)]:!sameRank?(8-row(move.from)):squareName(move.from) }
    } else if(capture) text+=files[col(move.from)]
    if(capture)text+='×'
    text+=squareName(move.to)
    if(move.promotion)text+='='+names[move.promotion]
    const replies=legalMoves(after)
    if(inCheck(after))text+=replies.length?'＋':'#'
    return text
  }

  function insufficient(s) {
    const material=s.board.map((p,i)=>({p,i})).filter(x=>x.p&&x.p.toUpperCase()!=='K')
    if(!material.length)return true
    if(material.some(x=>'PQR'.includes(x.p.toUpperCase())))return false
    if(material.length===1)return true
    if(material.every(x=>x.p.toUpperCase()==='B')) return new Set(material.map(x=>(row(x.i)+col(x.i))%2)).size===1
    if(material.length===2&&material.every(x=>x.p.toUpperCase()==='N')&&new Set(material.map(x=>color(x.p))).size===1)return true
    return false
  }

  function gameStatus() {
    if(result)return result
    const moves=legalMoves(state), check=inCheck(state), repeat=state.repetitions[positionKey(state)]||0
    if(!moves.length)return check?{over:true,text:`Мат. Победили ${state.turn==='w'?'чёрные':'белые'}.`}:{over:true,text:'Пат. Ничья.'}
    if(insufficient(state))return {over:true,text:'Ничья: недостаточно материала для мата.'}
    if(state.halfmove>=150)return {over:true,text:'Ничья: 75 ходов без взятия и хода пешкой.'}
    if(repeat>=5)return {over:true,text:'Ничья: позиция повторилась пять раз.'}
    const claims=[]
    if(state.halfmove>=100)claims.push('правилу 50 ходов')
    if(repeat>=3)claims.push('троекратному повторению')
    return {over:false,claim:claims.length?`Можно заявить ничью по ${claims.join(' и ')}.`:'',text:check?'Шах! Защитите короля.':'Выберите фигуру.'}
  }

  function saveSnapshot(){snapshots.push(JSON.stringify(state))}
  function makeMove(move){
    saveSnapshot()
    const before=state
    state=applyMove(state,move,true)
    state.moves.push(notation(before,move,state))
    selected=null;legalForSelected=[];result=null;render()
  }

  function choosePromotion(moves) {
    const box=document.querySelector('#promotionChoices');box.innerHTML=''
    for(const move of moves){const b=document.createElement('button');b.value=move.promotion;b.textContent=glyph[move.promotion];b.className=color(move.promotion)==='w'?'white-piece':'black-piece';b.onclick=()=>makeMove(move);box.append(b)}
    promotionEl.showModal()
  }

  function clickSquare(i) {
    if(gameStatus().over)return
    const options=legalForSelected.filter(m=>m.to===i)
    if(options.length){ if(options.length>1)choosePromotion(options);else makeMove(options[0]);return }
    if(color(state.board[i])===state.turn){selected=i;legalForSelected=legalMoves(state,i)}else{selected=null;legalForSelected=[]}
    render()
  }

  function render() {
    const gs=gameStatus(), checkKing=inCheck(state)?state.board.indexOf(state.turn==='w'?'K':'k'):-1, last=snapshots.length?state.moves.length?null:null:null
    boardEl.innerHTML=''
    for(let i=0;i<64;i++){
      const b=document.createElement('button'),p=state.board[i], target=legalForSelected.some(m=>m.to===i)
      b.className=`square ${(row(i)+col(i))%2?'dark':'light'}${selected===i?' selected':''}${target?(p?' capture':' move'):''}${i===checkKing?' check':''}`
      b.setAttribute('role','gridcell');b.setAttribute('aria-label',`${squareName(i)}${p?', '+glyph[p]:''}`)
      if(p)b.innerHTML=`<span class="piece ${color(p)==='w'?'white-piece':'black-piece'}">${glyph[p]}</span>`
      if(col(i)===0)b.insertAdjacentHTML('beforeend',`<span class="coord rank">${8-row(i)}</span>`)
      if(row(i)===7)b.insertAdjacentHTML('beforeend',`<span class="coord file">${files[col(i)]}</span>`)
      b.onclick=()=>clickSquare(i);boardEl.append(b)
    }
    badgeEl.classList.toggle('black',state.turn==='b');badgeEl.querySelector('b').textContent=gs.over?'Партия завершена':`Ход ${state.turn==='w'?'белых':'чёрных'}`
    statusEl.textContent=gs.text+(gs.claim?' '+gs.claim:'');claimEl.hidden=!gs.claim||gs.over
    document.querySelector('#capturedWhite').textContent=state.captured.filter(p=>color(p)==='b').map(p=>glyph[p]).join(' ')||'—'
    document.querySelector('#capturedBlack').textContent=state.captured.filter(p=>color(p)==='w').map(p=>glyph[p]).join(' ')||'—'
    historyEl.innerHTML=state.moves.length?'':'<p class="empty">Ходов пока нет</p>'
    for(let i=0;i<state.moves.length;i+=2)historyEl.insertAdjacentHTML('beforeend',`<span class="n">${i/2+1}.</span><span>${state.moves[i]||''}</span><span>${state.moves[i+1]||''}</span>`)
    historyEl.scrollTop=historyEl.scrollHeight
  }

  function reset(){state=freshState();state.repetitions[positionKey(state)]=1;snapshots=[];selected=null;legalForSelected=[];result=null;render()}
  document.querySelector('#newGame').onclick=()=>{if(!state.moves.length||confirm('Начать новую партию? Текущая позиция будет потеряна.'))reset()}
  document.querySelector('#undo').onclick=()=>{if(!snapshots.length)return;state=JSON.parse(snapshots.pop());selected=null;legalForSelected=[];result=null;render()}
  claimEl.onclick=()=>{result={over:true,text:'Ничья заявлена.'};render()}
  reset()
})()
