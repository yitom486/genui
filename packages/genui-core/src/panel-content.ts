import type { GenUiElement } from './gen-ui.js'
import { GEN_UI_MAX_ARRAY_ITEMS } from './data-limits.js'

type Row = Record<string, unknown>

function record(value: unknown): value is Row {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function panelField(type: unknown) {
  switch (typeof type === 'string' ? type.trim() : '') {
    case 'Tabs': return 'tabs'
    case 'Accordion': return 'items'
    case 'Stepper': return 'steps'
  }
}

// Lift panel content before props sanitization. Nested components then pass through
// the same depth, size, identity and cycle checks as explicit children.
export function expandPanels(raw: Row, invalid?: (path: string) => void, truncated?: (field: string, count: number) => void) {
  const field = panelField(raw.type)
  if (!field || !record(raw.props)) return raw
  const items = raw.props[field]
  if (!Array.isArray(items)) return raw
  const panels = items.slice(0, GEN_UI_MAX_ARRAY_ITEMS)
  const inline = panels.some(item => record(item) && (
    record(item.content) || Array.isArray(item.content) || (field === 'tabs' && typeof item.content === 'string')
  ))
  if (!inline) return raw
  if (panels.length < items.length) truncated?.(field, items.length)

  const children: Row[] = []
  const metadata = panels.map((item, index) => {
    const content = record(item) ? item.content : undefined
    const plain = typeof content === 'string'
    if (raw.children === undefined) {
      if (record(content) && typeof content.type === 'string') children.push(content)
      else if (plain && field === 'tabs') children.push({ type: 'Text', props: { content } })
      else {
        // Empty slots keep all later panels at their original indices.
        const path = field + '[' + index + '].content'
        if (record(content)) invalid?.(path)
        const nodes = Array.isArray(content) ? content.map((child, i) => {
          if (typeof child === 'string') return { type: 'Text', props: { content: child } }
          if (record(child) && typeof child.type === 'string') return child
          invalid?.(path + '[' + i + ']')
          return null
        }).filter(Boolean) : []
        children.push({ type: 'Stack', children: nodes })
      }
    }
    if (!record(item) || (plain && field !== 'tabs')) return item
    const meta = { ...item }
    delete meta.content
    return meta
  })
  return { ...raw, props: { ...raw.props, [field]: metadata }, children: raw.children ?? children }
}

// The protocol and JSONL removal paths share the same positional metadata.
// Do not guess which panel owns a child when an older document has mismatched lengths.
export function withoutChildren(element: GenUiElement, removed: ReadonlySet<string>): GenUiElement {
  const ids = element.children
  if (!ids?.some(id => removed.has(id))) return element
  const next = { ...element }
  const remaining = ids.filter(id => !removed.has(id))
  if (remaining.length) next.children = remaining
  else delete next.children
  const field = element.type === 'Grid' ? 'spans' : panelField(element.type)
  const slots = field && element.props?.[field]
  if (field && Array.isArray(slots) && (field === 'spans' || slots.length === ids.length)) {
    next.props = {
      ...element.props,
      [field]: slots.filter((_, index) => index >= ids.length || !removed.has(ids[index]!)),
    }
  }
  return next
}
