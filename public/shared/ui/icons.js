function svg(paths, size = 24) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  node.setAttribute('viewBox', '0 0 24 24')
  node.setAttribute('width', String(size))
  node.setAttribute('height', String(size))
  node.setAttribute('fill', 'none')
  node.setAttribute('aria-hidden', 'true')
  node.setAttribute('overflow', 'visible')
  node.classList.add('icon')
  node.innerHTML = paths
  return node
}

export function iconSearch(size = 20) {
  return svg(
    '<circle cx="11" cy="11" r="6.5" stroke="currentColor" stroke-width="1.5"/>' +
    '<path d="M16.5 16.5L20 20" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
    size,
  )
}

/** Open slot: thin ring + medium plus (different weights, crisp) */
export function iconPlus(size = 24) {
  return svg(
    '<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.5"/>' +
    '<path d="M12 8v8M8 12h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    size,
  )
}

export function iconPlusPlain(size = 16) {
  return svg(
    '<path d="M12 7v10M7 12h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    size,
  )
}

/** User: one weight for head + shoulders */
export function iconUser(size = 24) {
  return svg(
    '<circle cx="12" cy="8" r="3.5" stroke="currentColor" stroke-width="1.75"/>' +
    '<path d="M5.5 18.5c1.4-2.8 3.7-4.25 6.5-4.25s5.1 1.45 6.5 4.25" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>',
    size,
  )
}

export function wrapIcon(icon, className = '') {
  const wrap = document.createElement('span')
  wrap.className = 'icon-wrap' + (className ? ' ' + className : '')
  wrap.append(icon)
  return wrap
}
