/** Circular page/data loader — one bright arc. */

export function createLoader({ size = 56, label = 'Загрузка' } = {}) {
  const wrap = document.createElement('span')
  wrap.className = 'pt-loader'
  wrap.style.setProperty('--pt-loader-size', size + 'px')
  wrap.setAttribute('role', 'status')
  wrap.setAttribute('aria-label', label)
  wrap.innerHTML =
    '<svg viewBox="0 0 80 80" focusable="false" aria-hidden="true">' +
      '<circle class="pt-loader-track" cx="40" cy="40" r="34" fill="none"/>' +
      '<g class="pt-loader-spin">' +
        '<circle class="pt-loader-seg" cx="40" cy="40" r="34" fill="none"/>' +
      '</g>' +
    '</svg>'
  return wrap
}

function hidePageLoader(root) {
  root = root || document.getElementById('page-loader')
  if (root) {
    root.classList.remove('is-on')
    root.hidden = true
  }
  document.body.classList.remove('is-page-loading')
}

const PAGE_LOADER_MIN_MS = 1000

/** Full-viewport page loader. Reuses #page-loader if present. Call hide() when ready. */
export function mountPageLoader({ label = 'Загрузка' } = {}) {
  let root = document.getElementById('page-loader')
  if (!root) {
    root = document.createElement('div')
    root.id = 'page-loader'
    root.className = 'pt-loader-screen'
    document.body.prepend(root)
  }
  if (!root.querySelector('.pt-loader')) {
    root.replaceChildren(createLoader({ size: 72, label }))
  } else {
    root.querySelector('.pt-loader')?.setAttribute('aria-label', label)
  }
  root.hidden = false
  root.classList.add('is-on')
  document.body.classList.add('is-page-loading')
  const shownAt = performance.now()
  let hidden = false
  return {
    root,
    async hide() {
      if (hidden) return
      hidden = true
      const left = PAGE_LOADER_MIN_MS - (performance.now() - shownAt)
      if (left > 0) await new Promise(resolve => setTimeout(resolve, left))
      hidePageLoader(root)
    },
  }
}

/** Inline loader host: show/hide while fetching. */
export function bindInlineLoader(host, { size = 48, label = 'Загрузка' } = {}) {
  if (!host) return { show() {}, hide() {} }
  const loader = createLoader({ size, label })
  loader.classList.add('pt-loader--inline')
  return {
    show() {
      host.hidden = false
      host.replaceChildren(loader)
      host.classList.add('is-loading')
    },
    hide() {
      host.classList.remove('is-loading')
      if (host.contains(loader)) loader.remove()
    },
  }
}
