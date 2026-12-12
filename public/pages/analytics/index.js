const backLink = document.querySelector('.report-back')
if (window !== window.top) backLink.hidden = true
else if (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1) {
  backLink.textContent = '← Назад'
  backLink.onclick = event => { event.preventDefault(); history.back() }
}

const byId = id => document.getElementById(id)
const number = new Intl.NumberFormat('ru-RU')
const clock = new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})
const percent = new Intl.NumberFormat('ru-RU', {
  style: 'percent',
  maximumFractionDigits: 1,
})

const stages = [
  ['created', 'Создали комнату'],
  ['guestConnected', 'Друг подключился'],
  ['bothReady', 'Оба готовы'],
  ['started', 'Начали вместе'],
  ['bothPlayed', 'Оба сделали ход'],
]

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function duration(ms) {
  if (ms === null || ms === undefined) return '—'
  if (ms < 1000) return number.format(ms) + ' мс'
  const seconds = Math.round(ms / 1000)
  const minutes = Math.floor(seconds / 60)
  return (minutes ? minutes + ' мин ' : '') + (seconds % 60) + ' с'
}

function funnelRow(label, count, created) {
  const row = el('li', 'funnel-row')
  const header = el('div', 'funnel-label')
  header.append(el('span', '', label), el('strong', '', number.format(count)))
  const track = el('div', 'funnel-track')
  track.setAttribute('aria-hidden', 'true')
  const bar = el('span', 'funnel-bar')
  bar.style.width = (created ? (count / created) * 100 : 0) + '%'
  track.append(bar)
  row.append(header, track)
  return row
}

function feedbackBadge(game) {
  if (!game.easy && !game.difficult) {
    return el('span', 'badge', 'Нет ответов')
  }
  const wrap = el('span')
  if (game.easy) {
    const ok = el('span', 'badge ok', 'Удобно ' + game.easy)
    wrap.append(ok, document.createTextNode(' '))
  }
  if (game.difficult) {
    wrap.append(el('span', 'badge warn', 'Сложности ' + game.difficult))
  }
  return wrap
}

function gameRow(game) {
  const tr = el('tr')
  const cells = [
    el('td', '', game.title),
    el('td', 'num', number.format(game.selectedRooms)),
    el('td', 'num', number.format(game.starts)),
    el('td', 'num', number.format(game.bothPlayed)),
  ]
  const feedback = el('td')
  feedback.append(feedbackBadge(game))
  tr.append(...cells, feedback)
  return tr
}

function render(snapshot) {
  const { funnel, reliability, startedAt, updatedAt, demo } = snapshot
  const mode = demo ? 'Тестовый режим' : 'Боевой прогон'
  byId('period').textContent =
    mode + ' · с ' + clock.format(new Date(startedAt)) +
    ' · обновлено ' + clock.format(new Date(updatedAt))

  byId('conversion').textContent = funnel.created
    ? percent.format(funnel.started / funnel.created)
    : '—'
  byId('conversion-context').textContent = funnel.created
    ? number.format(funnel.started) + ' из ' + number.format(funnel.created)
    : 'Комнат пока нет'
  byId('continued').textContent = number.format(snapshot.continuedRooms)
  byId('time-to-start').textContent = duration(snapshot.medianFirstStartMs)
  byId('recovery').textContent =
    number.format(reliability.recovered) + '/' + number.format(reliability.disconnects)
  byId('recovery-hint').textContent = 'Восстановлений / отключений'
  byId('time-offline').textContent = duration(reliability.medianOfflineMs)
  byId('duplicates').textContent = number.format(reliability.ignoredRepeats)
  byId('funnel').replaceChildren(
    ...stages.map(([key, label]) => funnelRow(label, funnel[key], funnel.created)),
  )
  byId('game-results').replaceChildren(...snapshot.games.map(gameRow))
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
    byId('analytics-error').textContent =
      'Не удалось обновить данные. Повторим подключение автоматически.'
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
