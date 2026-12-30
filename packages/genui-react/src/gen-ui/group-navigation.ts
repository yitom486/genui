import type { KeyboardEvent } from 'react'

export function isShortcut(event: KeyboardEvent) {
  return event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing
}

/** Keep one tab stop per group. Reuse the normal click path for selection and state updates. */
export function moveSelection(event: KeyboardEvent<HTMLButtonElement>) {
  const current = event.currentTarget
  const group = current.parentElement
  if (!group || isShortcut(event)) return
  const radio = current.getAttribute('role') === 'radio'
  const selector = radio ? '[role="radio"]' : '[role="tab"]'
  const items = Array.from(group.querySelectorAll<HTMLButtonElement>(selector)).filter(el => !el.disabled)
  const index = items.indexOf(current)
  if (index < 0) return
  let next: number
  switch (event.key) {
    case 'Home': next = 0; break
    case 'End': next = items.length - 1; break
    case 'ArrowLeft':
    case 'ArrowRight': {
      const rtl = getComputedStyle(group).direction === 'rtl'
      next = index + ((event.key === 'ArrowRight') !== rtl ? 1 : -1)
      break
    }
    case 'ArrowUp': if (!radio) return; next = index - 1; break
    case 'ArrowDown': if (!radio) return; next = index + 1; break
    default: return
  }
  event.preventDefault()
  const target = items[(next + items.length) % items.length]!
  target.focus()
  if (target !== current) target.click()
}
