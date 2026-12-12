import { wrapIcon } from '/shared/ui/icons.js'

function svg(paths, size = 40) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  node.setAttribute('viewBox', '0 0 24 24')
  node.setAttribute('width', String(size))
  node.setAttribute('height', String(size))
  node.setAttribute('fill', 'none')
  node.setAttribute('aria-hidden', 'true')
  node.classList.add('icon', 'game-icon')
  node.innerHTML = paths
  return node
}

const arts = {
  slash:
    '<path d="M7 19L17 5M10 19L20 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  pulse:
    '<circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="2"/>' +
    '<circle cx="12" cy="12" r="7" stroke="currentColor" stroke-width="1.5" opacity=".85"/>' +
    '<circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="1.5" opacity=".45"/>',
  flight:
    '<path d="M12 3l8 16-8-3.5L4 19l8-16z" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>',
  chess:
    '<path d="M8 20h8M9.5 20l.7-3.5h3.6l.7 3.5M10 16.5c-1.8-.6-3-2.2-3-4.2 0-1.5.8-2.4 1.8-3.1L10 6h4l1.2 3.2c1 .7 1.8 1.6 1.8 3.1 0 2-1.2 3.6-3 4.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M10 6c0-1.2.9-2 2-2s2 .8 2 2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  checkers:
    '<circle cx="12" cy="12" r="7.5" stroke="currentColor" stroke-width="1.75"/>' +
    '<circle cx="12" cy="12" r="3.5" stroke="currentColor" stroke-width="1.75"/>',
  'tic-tac-toe':
    '<path d="M7 7l4 4M11 7L7 11" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>' +
    '<circle cx="16" cy="16" r="3" stroke="currentColor" stroke-width="1.75"/>',
  backgammon:
    '<path d="M5 19V6l7 10L19 6v13" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>' +
    '<circle cx="9" cy="9.5" r="1.1" fill="currentColor"/>' +
    '<circle cx="15" cy="9.5" r="1.1" fill="currentColor"/>',
  uno:
    '<rect x="6" y="4" width="12" height="16" rx="2.5" stroke="currentColor" stroke-width="1.75"/>' +
    '<path d="M9.5 12h5M12 9.5v5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>',
  'sea-battle':
    '<path d="M4 16c2.5-2 5-3 8-3s5.5 1 8 3" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>' +
    '<path d="M12 5v8M9 9h6" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>' +
    '<circle cx="12" cy="17.5" r="1.25" fill="currentColor"/>',
  carcassonne:
    '<rect x="4.5" y="4.5" width="15" height="15" rx="2" stroke="currentColor" stroke-width="1.75"/>' +
    '<path d="M12 4.5v15M4.5 12h15" stroke="currentColor" stroke-width="1.5"/>',
}

const coverImages = {
  slash: '/app/covers/slash.jpg',
  pulse: '/app/covers/pulse.png',
  flight: '/app/covers/flight.png',
  chess: '/app/covers/chess.png',
  checkers: '/app/covers/checkers.png',
  'tic-tac-toe': '/app/covers/tic-tac-toe.png',
  backgammon: '/app/covers/backgammon.png',
  uno: '/app/covers/uno.png',
  'sea-battle': '/app/covers/sea-battle.png',
  carcassonne: '/app/covers/carcassonne.png',
  pyramid: '/app/covers/pyramid.jpg',
  amerikanka: '/app/covers/amerikanka.png',
  pool: '/app/covers/pool.png',
  nineball: '/app/covers/nineball.png',
  'double-klondike': '/app/covers/double-klondike.jpg',
  'spider-duel': '/app/covers/spider-duel.png',
  durak: '/app/covers/durak.png',
  war: '/app/covers/war.png',
  'crazy-eights': '/app/covers/crazy-eights.png',
  gin: '/app/covers/gin.png',
  blackjack: '/app/covers/blackjack.png',
  'air-hockey': '/app/covers/air-hockey.jpg',
  'ping-pong': '/app/covers/ping-pong.png',
}

export function gameCoverIcon(gameId, size = 40) {
  const imageSrc = coverImages[gameId]
  if (imageSrc) {
    const img = document.createElement('img')
    img.className = 'game-cover-image'
    img.src = imageSrc
    img.alt = ''
    img.decoding = 'async'
    img.draggable = false
    return img
  }
  const paths = arts[gameId] || arts.pulse
  return wrapIcon(svg(paths, size), 'game-art')
}
