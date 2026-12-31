export const GEN_UI_MAX_ARRAY_ITEMS = 500
export const GEN_UI_MAX_TEXT_CHARS = 8000
export const GEN_UI_MAX_OBJECT_FIELDS = 200

const limits = {
  ARRAY_TRUNCATED: GEN_UI_MAX_ARRAY_ITEMS,
  TEXT_TRUNCATED: GEN_UI_MAX_TEXT_CHARS,
  OBJECT_TRUNCATED: GEN_UI_MAX_OBJECT_FIELDS,
}
type Code = keyof typeof limits

function isCode(value: unknown): value is Code {
  return typeof value === 'string' && Object.hasOwn(limits, value)
}

export interface GenUiTruncation {
  code: Code
  path: string
  originalCount: number
  retainedCount: number
  limit: number
  message: string
  hint?: string
}
export type GenUiArrayTruncation = GenUiTruncation & { code: 'ARRAY_TRUNCATED' }

export interface GenUiLimitOptions {
  onTruncation?: 'warn' | 'reject'
  /** Reject partial arrays even if other data may be previewed. */
  onArrayTruncation?: 'warn' | 'reject'
}

export function rejectsGenUiTruncation(options: GenUiLimitOptions, issue: GenUiTruncation) {
  return options.onTruncation === 'reject' ||
    (issue.code === 'ARRAY_TRUNCATED' && options.onArrayTruncation === 'reject')
}

export function fieldPath(parent: string, key: string) {
  return /[.\[\]"]|^$/.test(key) ? parent + '[' + JSON.stringify(key) + ']' : parent + '.' + key
}

export function propsPath(id: string) {
  return fieldPath('elements', id) + '.props'
}

export function under(path: string, prefix: string) {
  return path === prefix || path.startsWith(prefix + '.') || path.startsWith(prefix + '[')
}

// Rebuild messages locally and only restore counts for fields still at the same limit.
export function previousCounts(raw: unknown) {
  if (!Array.isArray(raw) || !raw.length) return
  const counts = new Map<string, number>()
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const { code, path, retainedCount, originalCount } = item
    if (!isCode(code)) continue
    const limit = limits[code]
    if (typeof path === 'string' && Number.isSafeInteger(originalCount) &&
        originalCount > limit && retainedCount === limit) counts.set(code + ':' + path, originalCount)
  }
  return counts
}

export interface DataAudit {
  path: string
  previous?: ReadonlyMap<string, number>
  issues: GenUiTruncation[]
}

export function childAudit(audit: DataAudit | undefined, field: number | string, value: unknown) {
  if (!audit || (typeof value !== 'object' && !(typeof value === 'string' && value.length >= GEN_UI_MAX_TEXT_CHARS))) return
  const path = typeof field === 'number' ? audit.path + '[' + field + ']' : fieldPath(audit.path, field)
  return { ...audit, path }
}

export function reportLimit(audit: DataAudit, code: Code, input: number, retained: number) {
  const limit = limits[code]
  if (retained !== limit) return
  const originalCount = input > retained ? input : audit.previous?.get(code + ':' + audit.path)
  if (!originalCount) return
  const unit = code === 'ARRAY_TRUNCATED' ? '项' : code === 'TEXT_TRUNCATED' ? '个字符' : '个字段'
  audit.issues.push({
    code, path: audit.path, originalCount, retainedCount: retained, limit,
    message: `输入 ${originalCount} ${unit}，仅保留 ${retained} ${unit}。计算和筛选结果可能不完整。`,
  })
}
