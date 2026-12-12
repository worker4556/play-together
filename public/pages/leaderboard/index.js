const backLink = document.querySelector('.report-back')
if (window !== window.top) backLink.hidden = true
else if (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1) {
  backLink.textContent = '← Назад'
  backLink.onclick = event => { event.preventDefault(); history.back() }
}

const filter = document.querySelector('#leaderboard-game')
const status = document.querySelector('#leaderboard-status')
const players = document.querySelector('#leaderboard-players')
const sessions = document.querySelector('#leaderboard-sessions')
const date = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short' })
let request = 0
let initialGame = new URLSearchParams(location.search).get('game')

function row(values) {
  const tr = document.createElement('tr')
  for (const value of values) {
    const td = document.createElement('td')
    td.textContent = value
    tr.append(td)
  }
  return tr
}

function result(session) {
  if (session.outcome === 'cancelled') return 'Прервана · без очков'
  if (!session.finishedAt) return 'Нет результата'
  if (!session.eligible) return 'Вне зачёта'
  if (session.outcome === 'team-win') return 'Командная цель выполнена'
  if (session.outcome === 'team-loss') return 'Командная цель не выполнена'
  if (session.outcome === 'draw') return 'Ничья'
  return 'Победитель — ' + session.players[session.outcome]
}

async function load() {
  const current = ++request
  const query = filter.value ? '?game=' + encodeURIComponent(filter.value) : ''
  try {
    const response = await fetch('/api/leaderboard' + query)
    if (!response.ok) throw new Error()
    const data = await response.json()
    if (current !== request) return
    if (filter.options.length === 1) {
      for (const game of data.games) filter.add(new Option(game.title, game.id))
      if (initialGame && data.games.some(game => game.id === initialGame)) {
        filter.value = initialGame
        initialGame = null
        return load()
      }
    }
    const titles = new Map(data.games.map(game => [game.id, game.title]))
    status.textContent = `Сессий начато: ${data.sessions}. Завершено: ${data.completed}.` +
      (data.ranking.length ? '' : ' Рейтинг пока пуст.')
    players.replaceChildren(...data.ranking.map((item, index) => row([
      index + 1, item.name, item.points, item.played, item.wins, item.draws, item.losses,
    ])))
    sessions.replaceChildren(...data.recent.map(item => row([
      date.format(new Date(item.startedAt)), titles.get(item.game) || item.game,
      item.players.host + ' / ' + item.players.guest, result(item),
    ])))
  } catch {
    if (current === request) status.textContent = 'Не удалось загрузить таблицу лидеров.'
  }
}
filter.onchange = load
load()
