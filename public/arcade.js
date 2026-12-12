const byId = id => document.getElementById(id)
const board = byId('arcade-board')
let current
let launch
let player
let active
let send
let previousState
let syncedAt
let syncedNow
let lastInput = 0

function buttonFor(slot) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'arcade-cell'
  const number = document.createElement('span')
  number.className = 'arcade-key'
  number.textContent = String(slot + 1)
  const marker = document.createElement('span')
  marker.className = 'arcade-marker'
  marker.setAttribute('aria-hidden', 'true')
  button.append(number, marker)
  if (current.kind === 'flight') {
    for (const role of ['host', 'guest']) {
      const craft = document.createElement('span')
      craft.className = 'aircraft ' + role
      craft.setAttribute('aria-hidden', 'true')
      button.append(craft)
    }
  }
  button.onclick = () => perform(slot)
  return button
}

function paintBoard(update) {
  const size = current.kind === 'pulse' ? 9 : 3
  if (update || board.children.length !== size) {
    board.className = 'arcade-board ' + current.kind + '-board'
    board.replaceChildren(...Array.from({ length: size }, (_, slot) => buttonFor(slot)))
  }
  for (const [slot, button] of [...board.children].entries()) {
    const isFlight = current.kind === 'flight'
    const target = isFlight ? null : current.board.find(item => item.slot === slot)
    const obstacle = isFlight && current.board.includes(slot)
    button.dataset.playable = String(isFlight || !!(target && !target.hitBy))
    button.classList.toggle('target', !!target)
    button.classList.toggle('decoy', target?.value < 0)
    button.classList.toggle('bonus', target?.value === 2)
    button.classList.toggle('cleared', !!target?.hitBy)
    button.classList.toggle('hit-host', target?.hitBy === 'host')
    button.classList.toggle('hit-guest', target?.hitBy === 'guest')
    button.classList.toggle('blocked', obstacle)
    button.classList.toggle('host-lane', isFlight && current.lanes.host === slot)
    button.classList.toggle('guest-lane', isFlight && current.lanes.guest === slot)
    const label = isFlight ? (obstacle ? 'препятствие' : 'свободен') : targetLabel(target)
    button.setAttribute('aria-label', (isFlight ? 'Коридор ' : 'Цель ') + (slot + 1) + ' · ' + label)
    if (isFlight) button.setAttribute('aria-pressed', String(current.acted.includes(player) && current.lanes[player] === slot))
  }
}

function targetLabel(target) {
  if (target?.hitBy) return 'поражена'
  if (!target) return 'пусто'
  if (target.value < 0) return 'ложная'
  if (target.value === 2) return 'бонусная'
  return 'активна'
}

function animate() {
  if (!current || current.finished) return
  const now = current.pausedAt ?? (syncedNow + performance.now() - syncedAt)
  const left = current.waveEndsAt - now
  const progress = Math.max(0, Math.min(1, 1 - left / current.waveMs))
  const started = now >= current.startsAt
  byId('arcade-clock').textContent = current.pausedAt !== null ? 'Пауза · ждём игрока' : started
    ? Math.max(0, (current.endsAt - now) / 1000).toFixed(1) + ' с'
    : 'Старт через ' + Math.ceil((current.startsAt - now) / 1000)
  byId('arcade-timer-bar').style.width = (left > 0 ? (1 - progress) * 100 : 0) + '%'
  board.style.setProperty('--travel', progress.toFixed(3))
  board.classList.toggle('in-range', progress >= 0.5)
  const canPlay = active && current.pausedAt === null && started && left > 0 && (current.kind !== 'slash' || progress >= 0.5)
  for (const button of board.children) {
    const disabled = !canPlay || button.dataset.playable !== 'true'
    if (button.disabled !== disabled) button.disabled = disabled
  }
}

function perform(slot) {
  if (board.children[slot]?.disabled !== false || performance.now() - lastInput < 105) return
  lastInput = performance.now()
  send(current.wave, slot)
}

export function showArcade(snapshot, role, connected, action) {
  const changed = launch !== snapshot.launch?.id || current?.wave !== snapshot.round?.wave
  const finished = snapshot.round?.finished
  const endNow = finished && (!current?.finished || changed)
  current = snapshot.round
  launch = snapshot.launch?.id
  player = role
  active = connected
  send = action
  byId('arcade').hidden = !current
  byId('arcade-result').hidden = !finished
  if (!current) return
  if (previousState !== snapshot) {
    previousState = snapshot
    syncedNow = snapshot.serverTime
    syncedAt = performance.now()
  }
  const teamScore = current.scores.host + current.scores.guest
  byId('arcade-wave').textContent = 'Волна ' + (current.wave + 1) + ' из ' + current.waves
  byId('arcade-host').textContent = current.scores.host
  byId('arcade-guest').textContent = current.scores.guest
  byId('arcade-goal').textContent = 'Команда ' + teamScore + ' / ' + current.goal
  if (finished) {
    byId('arcade-clock').textContent = 'Раунд завершён'
    byId('arcade-timer-bar').style.width = '0%'
    for (const button of board.children) button.disabled = true
    if (endNow || !byId('arcade-result').textContent) {
      byId('arcade-result').textContent = teamScore >= current.goal
        ? 'Цель выполнена! Командный счёт ' + teamScore + '.'
        : 'Командный счёт ' + teamScore + ' из ' + current.goal + '.'
    }
    if (changed) paintBoard(changed)
    for (const button of board.children) button.disabled = true
    return
  }
  paintBoard(changed)
  animate()
}

window.addEventListener('keydown', event => {
  if (!current || current.finished || event.repeat || event.metaKey || event.ctrlKey || event.altKey ||
      event.target.closest('input, textarea, select, [contenteditable]') || !/^[1-9]$/.test(event.key)) return
  perform(Number(event.key) - 1)
})
setInterval(animate, 50)
