import { FORBIDDEN_GEN_UI_KEYS, GEN_UI_MAX_ID_CHARS, isPlainGenUiObject } from './gen-ui.js'

/** Expand one complete compact row before normal validation, without guessing missing fields. */
export function parseCompactRow(text: string): Record<string, unknown> | null {
  let row: unknown
  try {
    row = JSON.parse(text)
  } catch {
    return null
  }
  if (!Array.isArray(row) || row.length < 2 || row.length > 4) return null
  const [type, props, id, children] = row
  if (typeof type !== 'string' || !type.trim() || !isPlainGenUiObject(props)) return null
  const validId = (key: unknown) => typeof key === 'string' && key.trim().length > 0 &&
    key.length <= GEN_UI_MAX_ID_CHARS && !FORBIDDEN_GEN_UI_KEYS.has(key.trim())
  if (row.length >= 3 && !validId(id)) return null
  if (row.length === 4 && (!Array.isArray(children) || !children.every(validId))) return null
  return { type, props, ...(id && { id }), ...(children && { children }) }
}
