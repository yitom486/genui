import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore } from 'react'
import type { GenUiSpec } from '@yitom/genui-core'
import type { TableSort } from './table-data.js'

type TableView = { sort: TableSort | null, page: number, pageSize: number, search: string }

// Tabs unmount their panels. Keep view preferences on the card, outside form and shared state.
function createViews() {
  const views = new Map<string, TableView>()
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach(listener => listener())
  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    get: (id: string) => views.get(id),
    set(id: string, view: TableView) {
      views.set(id, view)
      notify()
    },
    prune(elements: GenUiSpec['elements']) {
      for (const id of views.keys()) {
        if (elements[id]?.type !== 'Table') views.delete(id)
      }
    },
    clear() {
      views.clear()
      notify()
    },
  }
}

export const TableViews = createContext<ReturnType<typeof createViews> | null>(null)

export function useCardTableViews(elements: GenUiSpec['elements']) {
  const [views] = useState(createViews)
  useEffect(() => views.prune(elements), [views, elements])
  return views
}

export function useTableView(id: string) {
  const card = useContext(TableViews)
  const [local] = useState(() => card ?? createViews())
  const views = card ?? local
  const snapshot = () => views.get(id)
  const view = useSyncExternalStore(views.subscribe, snapshot, snapshot)
  const setView = useCallback((next: TableView) => views.set(id, next), [views, id])
  return [view, setView] as const
}
