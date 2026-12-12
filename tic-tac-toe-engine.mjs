const wins = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]]

export function createTicTacToeGame() {
  return { board: Array(9).fill(null), turn: 'X', winner: null, status: 'Ход крестиков', history: [], finished: false }
}

export function playTicTacToeMove(game, symbol, cell) {
  if (game.finished || game.turn !== symbol || !Number.isInteger(cell) || cell < 0 || cell > 8 || game.board[cell]) return null
  const next = { ...game, board: [...game.board], history: [...game.history, cell] }
  next.board[cell] = symbol
  const line = wins.find(items => items.every(index => next.board[index] === symbol))
  if (line) {
    next.finished = true
    next.winner = symbol
    next.winLine = line
    next.status = `Победили ${symbol === 'X' ? 'крестики' : 'нолики'}.`
  } else if (next.board.every(Boolean)) {
    next.finished = true
    next.status = 'Ничья.'
  } else {
    next.turn = symbol === 'X' ? 'O' : 'X'
    next.status = `Ход ${next.turn === 'X' ? 'крестиков' : 'ноликов'}`
  }
  return next
}
