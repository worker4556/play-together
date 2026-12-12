import { bindMenu } from '/shared/ui/menu.js'
import { bindInlineLoader, mountPageLoader } from '/shared/ui/loader.js'

const filter = document.querySelector('#leaderboard-game')
const status = document.querySelector('#leaderboard-status')
const players = document.querySelector('#leaderboard-players')
const sessions = document.querySelector('#leaderboard-sessions')
const date = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short' })
let request = 0
let initialGame = new URLSearchParams(location.search).get('game')
let optionsReady = false
let firstPaint = true
const pageLoader = mountPageLoader()
const dataLoader = bindInlineLoader(status)

const gameMenu = bindMenu({
  root: document.querySelector('#leaderboard-menu'),
  onChange: () => load(),
})

function row(values, numeric = []) {
  const tr = document.createElement('tr')
  values.forEach((value, index) => {
    const td = document.createElement('td')
    td.textContent = value
    if (numeric.includes(index)) td.className = 'num'
    tr.append(td)
  })
  return tr
}

function emptyRow(cols, title, hint) {
  const tr = document.createElement('tr')
  const td = document.createElement('td')
  td.colSpan = cols
  td.className = 'leaderboard-empty'
  const strong = document.createElement('strong')
  strong.textContent = title
  const note = document.createElement('span')
  note.textContent = hint
  td.append(strong, note)
  tr.append(td)
  return tr
}

function result(session) {
  if (!session.finishedAt) return 'Нет результата'
  if (!session.eligible) return 'Вне зачёта'
  if (session.outcome === 'team-win') return 'Командная цель выполнена'
  if (session.outcome === 'team-loss') return 'Командная цель не выполнена'
  if (session.outcome === 'draw') return 'Ничья'
  return 'Победитель — ' + session.players[session.outcome]
}

function renderStatus(data) {
  status.replaceChildren()
  if (!data.sessions) {
    const title = document.createElement('strong')
    title.textContent = 'Пока тихо'
    const hint = document.createElement('p')
    hint.textContent = 'Сыграйте партию вдвоём — очки и имена появятся здесь.'
    const action = document.createElement('a')
    action.className = 'secondary'
    action.href = '/'
    action.textContent = 'Создать комнату'
    status.className = 'leaderboard-status is-empty'
    status.append(title, hint, action)
    return
  }

  status.className = 'leaderboard-status'
  const started = document.createElement('span')
  started.className = 'leaderboard-stat'
  started.textContent = data.sessions + ' начато'
  const done = document.createElement('span')
  done.className = 'leaderboard-stat'
  done.textContent = data.completed + ' завершено'
  status.append(started, done)
}

async function load() {
  const current = ++request
  const query = filter.value ? '?game=' + encodeURIComponent(filter.value) : ''
  if (!firstPaint) dataLoader.show()
  try {
    const response = await fetch('/api/leaderboard' + query)
    if (!response.ok) throw new Error()
    const data = await response.json()
    if (current !== request) return
    if (!optionsReady) {
      gameMenu.setOptions([
        { value: '', label: 'Все игры' },
        ...data.games.map(game => ({ value: game.id, label: game.title })),
      ])
      optionsReady = true
      if (initialGame && data.games.some(game => game.id === initialGame)) {
        const game = data.games.find(item => item.id === initialGame)
        initialGame = null
        gameMenu.setValue(game.id)
        await load()
        return
      }
    }
    const titles = new Map(data.games.map(game => [game.id, game.title]))
    dataLoader.hide()
    renderStatus(data)
    players.replaceChildren(...(data.ranking.length
      ? data.ranking.map((item, index) => row([
        index + 1, item.name, item.points, item.played, item.wins, item.draws, item.losses,
      ], [2, 3, 4, 5, 6]))
      : [emptyRow(7, 'Рейтинг пуст', 'Имена появятся после первой завершённой партии.')]))
    sessions.replaceChildren(...(data.recent.length
      ? data.recent.map(item => row([
        date.format(new Date(item.startedAt)), titles.get(item.game) || item.game,
        item.players.host + ' / ' + item.players.guest, result(item),
      ]))
      : [emptyRow(4, 'Сессий ещё нет', 'Загляните сюда после игры.')]))
    if (firstPaint) {
      firstPaint = false
      pageLoader.hide()
    }
  } catch {
    if (current !== request) return
    dataLoader.hide()
    status.className = 'leaderboard-status is-error'
    status.textContent = 'Не удалось загрузить рейтинг. Обновите страницу.'
    if (firstPaint) {
      firstPaint = false
      pageLoader.hide()
    }
  }
}

load()
