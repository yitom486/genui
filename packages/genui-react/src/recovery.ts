import { createContext } from 'react'
import type { GenUiState } from './gen-ui/gen-ui-types.js'

// One in-memory checkpoint per source. Never put input values in diagnostics.
export interface CardCheckpoint {
  id: string
  scope?: string
  defaults: GenUiState
  state: GenUiState
}
export const RecoveryContext = createContext<{ current?: CardCheckpoint } | null>(null)

export function recoverFields(saved: CardCheckpoint | undefined, id: string, scope: string | undefined, defaults: GenUiState) {
  if (!saved || saved.id !== id || saved.scope !== scope) return defaults
  const initial = { ...defaults }
  for (const [key, value] of Object.entries(defaults)) {
    if (!Object.hasOwn(saved.defaults, key) || !Object.hasOwn(saved.state, key)) continue
    const old = saved.defaults[key]
    if (Object.is(value, old) || (value && typeof value === 'object' && JSON.stringify(old) === JSON.stringify(value))) {
      initial[key] = saved.state[key]
    }
  }
  return initial
}
