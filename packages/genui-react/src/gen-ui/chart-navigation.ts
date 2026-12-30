import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { isShortcut } from './group-navigation.js'

export interface ChartSelection {
  /** An omitted index leaves the selection local to the chart. */
  selectedIndex?: number | null
  onSelectIndex?: (index: number | null) => void
}

/** One tab stop for the plot. Previewing a point must never filter another component. */
export function useChartCursor<T extends HTMLDivElement | SVGSVGElement = HTMLDivElement>(count: number, selection: ChartSelection, columns = 1, initial = 0, matrix = false) {
  const ref = useRef<T>(null)
  const [pinned, setPinned] = useState<number | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const last = Math.max(0, count * columns - 1)
  const { selectedIndex, onSelectIndex } = selection
  const selected = selectedIndex === undefined ? pinned
    : selectedIndex === null ? null : selectedIndex * columns + (pinned ?? 0) % columns
  const index = Math.min(hover ?? selected ?? initial, last)
  const row = Math.floor(index / columns)
  const col = index % columns

  function select(next: number | null) {
    setHover(null)
    setPinned(next)
    onSelectIndex?.(next === null ? null : Math.floor(next / columns))
  }

  function onKeyDown(event: KeyboardEvent) {
    if (isShortcut(event)) return
    let next: number | null
    switch (event.key) {
      case 'ArrowLeft': next = matrix && col === 0 ? index : index - 1; break
      case 'ArrowRight': next = matrix && col === columns - 1 ? index : index + 1; break
      case 'ArrowDown': next = matrix ? (row < count - 1 ? index + columns : index) : index - 1; break
      case 'ArrowUp': next = matrix ? (row ? index - columns : index) : index + 1; break
      case 'Home': next = 0; break
      case 'End': next = last; break
      case 'Enter': case ' ': next = selected === index ? null : index; break
      case 'Escape':
        if (selected === null) return
        event.stopPropagation()
        next = null
        break
      default: return
    }
    event.preventDefault()
    select(next === null ? null : Math.min(last, Math.max(0, next)))
  }

  const point = (i: number) => ({
    'data-chart-index': i,
    onPointerEnter: (event: PointerEvent) => { if (event.pointerType === 'mouse') setHover(i) },
    onPointerLeave: () => setHover(null),
    onClick: () => {
      ref.current?.focus({ preventScroll: true })
      select(i === selected ? null : i)
    },
  })
  const control = {
    ref,
    role: 'slider',
    tabIndex: 0,
    'aria-valuemin': 1,
    'aria-valuemax': last + 1,
    'aria-valuenow': index + 1,
    onKeyDown,
  }
  return { row, col, point, control, setHover, select, selected }
}
