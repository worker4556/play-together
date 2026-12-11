const byId = id => document.getElementById(id)
const number = new Intl.NumberFormat('ru-RU')
const clock = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const percent = new Intl.NumberFormat('ru-RU', { style: 'percent', maximumFractionDigits: 1 })
const stages = [
  ['created', 'Создали комнату'],
  ['guestConnected', 'Друг подключился'],
  ['bothReady', 'Оба отметились готовыми'],
  ['started', 'Начали вместе'],
  ['bothPlayed', 'Оба сделали ход в игре'],
]

function element(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function duration(ms) {
  if (ms === null) return 'Пока нет замеров'
  if (ms < 1000) return number.format(ms) + ' мс'
  const seconds = Math.round(ms / 1000)
  const minutes = Math.floor(seconds / 60)
  return (minutes ? minutes + ' мин ' : '') + seconds % 60 + ' с'
}

function funnelRow(label, count, created) {
  const row = element('li', 'funnel-row')
  const header = element('div', 'funnel-label')
  header.append(element('span', '', label), element('strong', '', number.format(count)))
  const track = element('div', 'funnel-track')
  track.setAttribute('aria-hidden', 'true')
  const bar = element('span', 'funnel-bar')
  bar.style.width = (created ? count / created * 100 : 0) + '%'
  track.append(bar)
  row.append(header, track)
  return row
}

function gameCard(game) {
  const card = element('article', 'game-result')
  const metrics = element('dl', 'game-metrics')
  const rows = [
    ['Комнат выбрали игру', game.selectedRooms],
    ['Совместных стартов', game.starts],
    ['Раундов с участием обоих', game.bothPlayed],
  ]
  for (const [label, value] of rows) {
    const metric = element('div')
    metric.append(element('dt', '', label), element('dd', '', number.format(value)))
    metrics.append(metric)
  }
  const feedback = game.easy || game.difficult
    ? 'Удобно · ' + game.easy + '    Были сложности · ' + game.difficult
    : 'Пока без ответов игроков'
  card.append(element('h3', '', game.title), metrics, element('p', 'game-feedback', feedback))
  return card
}

function render(snapshot) {
  const { funnel, reliability, startedAt, updatedAt, demo } = snapshot
  const mode = demo ? 'Тестовые прогоны' : 'Обычный запуск'
  byId('period').textContent = mode + ' · С ' + clock.format(new Date(startedAt)) +
    ' · Обновлено в ' + clock.format(new Date(updatedAt))
  byId('conversion').textContent = funnel.created ? percent.format(funnel.started / funnel.created) : '—'
  byId('conversion-context').textContent = funnel.created
    ? number.format(funnel.started) + ' из ' + number.format(funnel.created)
    : 'Комнат пока нет'
  byId('time-to-start').textContent = duration(snapshot.medianFirstStartMs)
  byId('continued').textContent = number.format(snapshot.continuedRooms)
  byId('recovery').textContent = number.format(reliability.recovered) + ' из ' + number.format(reliability.disconnects)
  byId('time-offline').textContent = duration(reliability.medianOfflineMs)
  byId('duplicates').textContent = number.format(reliability.ignoredRepeats)
  byId('funnel').replaceChildren(...stages.map(([key, label]) => funnelRow(label, funnel[key], funnel.created)))
  byId('game-results').replaceChildren(...snapshot.games.map(gameCard))
  byId('report').hidden = false
}

let refreshTimer
let loading = false
async function refresh() {
  if (document.hidden || loading) return
  loading = true
  try {
    const response = await fetch('/api/analytics', { signal: AbortSignal.timeout(2500) })
    if (!response.ok) throw new Error()
    render(await response.json())
    byId('analytics-error').hidden = true
  } catch {
    byId('analytics-error').textContent = 'Не удалось обновить данные. Повторим подключение автоматически.'
    byId('analytics-error').hidden = false
  } finally {
    loading = false
    clearTimeout(refreshTimer)
    if (!document.hidden) refreshTimer = setTimeout(refresh, 2000)
  }
}

document.addEventListener('visibilitychange', () => {
  clearTimeout(refreshTimer)
  if (!document.hidden) refresh()
})
refresh()
