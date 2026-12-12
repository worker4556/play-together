import { createCheckersGame, checkersLegalMoves, playCheckersMove } from '/checkers-engine.js'

const board = document.querySelector('#board')
const status = document.querySelector('#status')
const history = document.querySelector('#history')
let game, selected = null

function render() {
  const legal = selected === null ? [] : checkersLegalMoves(game, selected)
  board.replaceChildren(...game.board.map((piece, index) => {
    const cell = document.createElement('button')
    cell.className = `cell ${(Math.floor(index/8)+index%8)%2?'dark':'light'}${selected===index?' selected':''}${legal.some(move=>move.to===index)?' target':''}`
    if (piece) {
      const disc = document.createElement('span')
      disc.className = `disc ${piece.toLowerCase()==='w'?'white':'black'}${piece===piece.toUpperCase()?' king':''}`
      disc.textContent = piece===piece.toUpperCase()?'★':''
      cell.append(disc)
    }
    cell.onclick = () => click(index)
    return cell
  }))
  status.textContent = game.status
  history.innerHTML = game.history.map((move,i)=>`<li>${i+1}. ${move.from+1} → ${move.to+1}${move.capture!==null?' ×':''}</li>`).join('')
}

function click(index) {
  if (game.finished) return
  const move = selected === null ? null : checkersLegalMoves(game, selected).find(candidate => candidate.to === index)
  if (move) { game = playCheckersMove(game, game.turn, selected, index); selected = game.forced }
  else if (game.board[index]?.toLowerCase()===game.turn && checkersLegalMoves(game,index).length) selected=index
  else selected=null
  render()
}

function reset(){game=createCheckersGame();selected=null;render()}
document.querySelector('#new-game').onclick=()=>{if(!game.history.length||confirm('Начать новую партию?'))reset()}
reset()
