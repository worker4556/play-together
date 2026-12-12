export function bindMenu({ root, onChange }) {
  const trigger = root.querySelector('.menu-trigger')
  const label = root.querySelector('.menu-trigger span')
  const list = root.querySelector('.menu-list')
  const input = root.querySelector('input[type="hidden"]')

  function close() {
    list.hidden = true
    trigger.setAttribute('aria-expanded', 'false')
    root.classList.remove('is-open')
  }

  function open() {
    if (trigger.disabled) return
    list.hidden = false
    trigger.setAttribute('aria-expanded', 'true')
    root.classList.add('is-open')
  }

  function setValue(value, silent = false) {
    const item = [...list.children].find(node => node.dataset.value === value) || list.children[0]
    if (!item) return
    input.value = item.dataset.value
    label.textContent = item.textContent
    for (const node of list.children) {
      node.setAttribute('aria-selected', String(node === item))
    }
    close()
    if (!silent) onChange?.(input.value)
  }

  function setDisabled(disabled) {
    trigger.disabled = !!disabled
    if (disabled) close()
  }

  function setOptions(options) {
    const current = input.value
    list.replaceChildren(...options.map(option => {
      const item = document.createElement('li')
      item.role = 'option'
      item.dataset.value = option.value
      item.textContent = option.label
      item.onclick = () => setValue(option.value)
      return item
    }))
    setValue(current, true)
  }

  trigger.addEventListener('click', event => {
    event.stopPropagation()
    if (list.hidden) open()
    else close()
  })

  for (const item of list.children) {
    item.role = 'option'
    item.onclick = () => setValue(item.dataset.value)
  }

  document.addEventListener('click', event => {
    if (!root.contains(event.target)) close()
  })

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') close()
  })

  setValue(input.value || list.children[0]?.dataset.value || '', true)

  return {
    get value() { return input.value },
    setValue: value => setValue(value, true),
    setDisabled,
    setOptions,
    close,
  }
}
