import { gameCoverIcon } from '/shared/ui/game-icons.js'
import { byId, shareOrigin, roomEvents } from '/shared/api/index.js'
import { showArcade } from '/widgets/arcade/index.js'

const labels = {
  host: 'Победил ведущий', guest: 'Победил друг', draw: 'Ничья',
  'team-win': 'Цель выполнена', 'team-loss': 'Цель не достигнута',
}

function seriesText(series, games) {
  const { host, guest, results } = series
  const final = results.length === 5
  const winner = host === guest ? 'draw' : host > guest ? 'host' : 'guest'
  const stage = final ? labels[winner] : 'Игра ' + (results.length + 1) + '/5 · ' +
    games.find(game => game.id === series.games[results.length]).title
  return 'Ведущий ' + host + ' : ' + guest + ' Друг · ' + stage
}

function drawRecap({ recap, series }, games) {
  const canvas = byId('evening')
  const ctx = canvas.getContext('2d')
  const gradient = ctx.createLinearGradient(0, 0, 980, 620)
  gradient.addColorStop(0, '#1459bc')
  gradient.addColorStop(1, '#041635')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 1000, 620)
  function line(text, y, size, color = '#fff') {
    ctx.fillStyle = color
    ctx.font = 'bold ' + size + 'px Gilroy, sans-serif'
    ctx.fillText(text, 60, y, 875)
  }
  const ids = Object.keys(recap.games)
  const total = Object.values(recap.games).reduce((a, b) => a + b, 0)
  const r = recap.results
  line('ИГРАЕМ ВМЕСТЕ    /    ' + new Date().toLocaleDateString('ru-RU'), 75, 26, '#ffac7e')
  line('Итоги вечера', 165, 72)
  line('Партий  ' + total + '     Разных игр  ' + ids.length, 245, 40)
  line('Победы   ·   Ведущий  ' + r.host + '    Друг  ' + r.guest + '    Ничьи  ' + r.draw, 314, 32)
  line('Командные цели   ·   ' + r['team-win'] + ' из ' + (r['team-win'] + r['team-loss']), 370, 32)
  const favorite = ids.sort((a, b) => recap.games[b] - recap.games[a])[0]
  line('Чаще играли   ·   ' + games.find(game => game.id === favorite).title, 426, 32)
  if (series || recap.lastSeries) line(seriesText(series || recap.lastSeries, games), 484, 28)
  const badge = ids.length >= 5 ? 'Исследователи каталога' : total >= 3 ? 'Сыгранная пара' : 'Первый финиш'
  line('★  ' + badge, 562, 38, '#a2f5c2')
  canvas.toBlob(blob => {
    const file = new File([blob], 'Вечер.png', { type: 'image/png' })
    const share = byId('share-image')
    share.hidden = !navigator.canShare?.({ files: [file] })
    share.onclick = async () => {
      try { await navigator.share({ files: [file] }) }
      catch (error) { if (error.name !== 'AbortError') share.hidden = true }
    }
    byId('save-image').onclick = () => {
      const link = document.createElement('a')
      link.download = file.name
      link.href = URL.createObjectURL(file)
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 5000)
    }
  })
  byId('recap-dialog').showModal()
}

export function setupParty(send) {
  const card = byId('pick-card')
  let start
  card.onpointerdown = event => {
    if (event.target.closest('button')) return
    start = event.clientX
    card.setPointerCapture(event.pointerId)
  }
  card.onpointercancel = () => { start = undefined }
  card.onpointerup = event => {
    if (start == null) return
    const distance = event.clientX - start
    start = undefined
    if (Math.abs(distance) > 55) byId(distance > 0 ? 'like' : 'skip').click()
  }
  byId('close-recap').onclick = () => byId('recap-dialog').close()
  let previous
  return (state, session, games, enabled) => {
    const { series, picking, launch, selection, card: id, recap, watchKey, watching } = state
    const stamp = [selection, launch?.id, state.round?.finished, id, recap.last, watching, enabled, state.votes.join()].join('|')
    if (stamp === previous) return
    previous = stamp
    const host = !!watchKey
    const active = picking || !!series
    const role = host ? 'host' : 'guest'
    byId('party-tools').hidden = false
    byId('watch-count').textContent = 'Зрителей · ' + watching
    byId('watch-link').hidden = !host
    byId('watch-link').onclick = async () => {
      const url = new URL(state.pilotEntry || '/', shareOrigin(state))
      url.hash = 'watch=' + state.id + '/' + watchKey
      try {
        await navigator.clipboard.writeText(url.href)
        byId('watch-link').textContent = 'Скопировано'
        setTimeout(() => { byId('watch-link').textContent = 'Ссылка зрителю' }, 1800)
      } catch { window.prompt('Ссылка только для просмотра', url.href) }
    }
    const actions = [
      ['pick', !host || active || launch, { type: 'pick' }],
      ['party', !host || active || launch, { type: 'party' }],
      ['cancel-mode', !host || !active || launch, { type: 'cancelMode' }],
      ['advance', !host || !series || !state.round?.finished, { type: 'advance' }],
      ['skip', !id, { type: 'swipe', like: false }],
      ['like', !id, { type: 'swipe', like: true }],
      ['rematch', !!series || !state.round?.finished, { type: 'vote', value: !state.votes.includes(role) }],
    ]
    for (const [name, hide, data] of actions) {
      const button = byId(name)
      button.hidden = !!hide
      button.disabled = !enabled
      button.onclick = () => send({ ...data, gameId: id, selection, launchId: launch?.id })
    }
    byId('advance').textContent = series?.results.length === 5 ? 'Завершить серию' : 'Следующая игра'
    byId('recap').hidden = !recap.last
    byId('recap').onclick = () => drawRecap(state, games)
    card.hidden = !id
    const note = byId('mode-note')
    note.textContent = ''
    if (series) {
      note.textContent = seriesText(series, games) + ' · Победа даёт 1 очко. В аркадах сравниваем личный счёт.'
    } else if (picking) {
      note.textContent = id ? 'Свайп вправо — играем, влево — пропускаем. Выберем первое совпадение.' : 'Ждём выбор друга…'
      if (id) {
        const game = games.find(item => item.id === id)
        const art = byId('card-cover')
        if (art.dataset.game !== game.id) {
          art.dataset.game = game.id
          art.replaceChildren(gameCoverIcon(game))
        }
        byId('card-index').textContent = game.category + ' · ' + (state.progress + 1) + '/' + games.length
        byId('card-title').textContent = game.title
        byId('card-detail').textContent = game.detail
      }
    } else if (!launch && state.match) {
      note.textContent = state.match === 'found' ? 'Совпадение! Подтвердите готовность.' : 'Совпадений нет. Попробуйте ещё раз или выберите игру вручную.'
    }
  }
}

export function spectate(games, key) {
  const [room, token] = key.split('/')
  byId('entry').hidden = true
  const launch = byId('launch')
  byId('entry').after(launch)
  launch.hidden = false
  const back = launch.querySelector('[data-lobby]')
  back.textContent = '← На главную'
  back.onclick = () => location.assign('/')
  byId('arcade-board').inert = true
  launch.querySelector('.room-chat').hidden = true
  byId('launch-label').textContent = 'Режим зрителя'
  const stream = roomEvents('/api/rooms/' + encodeURIComponent(room) + '/watch?key=' + encodeURIComponent(token))
  stream.onerror = () => {
    byId('launch-title').textContent = stream.readyState === EventSource.CLOSED ? 'Просмотр недоступен' : 'Восстанавливаем связь…'
  }
  stream.onmessage = event => {
    const state = JSON.parse(event.data)
    const game = games.find(item => item.id === state.gameId)
    byId('launch-title').textContent = game?.title || 'Игроки выбирают игру'
    const status = []
    if (state.series) status.push(seriesText(state.series, games))
    if (!state.launch) status.push('Ожидание старта')
    if (state.hidden) status.push('Скрытые позиции · Действий: ' + state.moves)
    if (state.finished) status.push(labels[state.result])
    byId('launch-description').textContent = status.join(' · ')
    byId('match-players').textContent = state.members?.map(m => m.name).join(' · ') || ''
    showArcade(state, 'host', false, {})
  }
}
