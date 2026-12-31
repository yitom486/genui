import type { GenUiQueryCache } from './query-cache.js'
import { propsPath, under } from './data-limits.js'
import { evaluateGenUiComputedDetailed, evaluateGenUiExprDetailed, isGenUiExprSyntaxValid } from './expression.js'
import {
  FORBIDDEN_GEN_UI_KEYS, GEN_UI_MAX_ID_CHARS, GEN_UI_MAX_SUBMIT_BYTES, GEN_UI_MAX_EXPR_CHARS,
  isPlainGenUiObject, type GenUiSpec,
} from './gen-ui.js'
import type { GenUiState } from './initial-state.js'

export const GEN_UI_MAX_ACTIONS = 8

export type GenUiActionStep =
  | { type: 'query' | 'mutation'; toolName: string; args?: GenUiState; resultKey?: string; when?: string }
  | { type: 'setState'; patch: GenUiState; when?: string }

export interface GenUiActionRequest {
  args: GenUiState
  toolName: string
  buttonId: string
  stepIndex: number
  signal: AbortSignal
}

/** Return JSON for a resultKey, or throw/reject to stop the sequence. */
export type GenUiActionHandler = (request: GenUiActionRequest) => unknown
export interface GenUiTools {
  queryCache?: GenUiQueryCache
  queries?: Record<string, GenUiActionHandler>
  mutations?: Record<string, GenUiActionHandler>
}

export type GenUiActionResult =
  | { ok: true; patch: GenUiState; skipped?: 'all' | 'mutations' }
  | { ok: false; stepIndex: number; message: string }

export type GenUiActionPlan =
  | { ok: false; path: string; message: string }
  | { ok: true; hasMutation: boolean; run: (state: GenUiState, signal?: AbortSignal) => Promise<GenUiActionResult> }

function validName(value: unknown): value is string {
  return typeof value === 'string' && value.length <= GEN_UI_MAX_ID_CHARS &&
    /^[a-zA-Z_][\w.:-]*$/.test(value) && !FORBIDDEN_GEN_UI_KEYS.has(value)
}

function handler(tools: GenUiTools, step: Exclude<GenUiActionStep, { type: 'setState' }>) {
  const registry = step.type === 'query' ? tools.queries : tools.mutations
  if (!registry || !Object.hasOwn(registry, step.toolName)) return
  const fn = registry[step.toolName]
  return typeof fn === 'function' ? fn : undefined
}

export function buildGenUiActionsPrompt(tools: GenUiTools) {
  const list = (entries: GenUiTools['queries']) => Object.keys(entries ?? {})
    .filter(name => validName(name) && typeof entries?.[name] === 'function').join(', ')
  const queries = list(tools.queries)
  const mutations = list(tools.mutations)
  if (!queries && !mutations) return ''
  return [
    '仅在用户点击 Button 时执行 props.actions，按顺序写 1–' + GEN_UI_MAX_ACTIONS + ' 步，不与 action 混用。',
    '每步为 {type:"query"|"mutation",toolName,args?,resultKey?} 或 {type:"setState",patch}。',
    '每步可选 when 布尔表达式，如 "book.left > 0"。为假跳过该步，求值失败则中止。',
    '只用已列工具。query 可用 ' + (queries || '无') + '。mutation 可用 ' + (mutations || '无') + '，按钮标签须明确写入后果。',
    'args 和 patch 为对象，可用完整的 "{{字段}}" 引用前一步 resultKey 或状态。失败即停止。',
  ].join('\n')
}

function validKey(key: unknown): key is string {
  return validName(key) && /^\w+$/.test(key) && !['true', 'false', 'null'].includes(key)
}

export function readActionSteps(props: GenUiState, path: string, tools?: GenUiTools):
  GenUiActionStep[] | { path: string; message: string } {
  const snapshot: GenUiActionStep[] = []
  const steps = props.actions
  if (Object.hasOwn(props, 'action') || !Array.isArray(steps) || !steps.length || steps.length > GEN_UI_MAX_ACTIONS) {
    return { path, message: 'actions 需要 1 至 ' + GEN_UI_MAX_ACTIONS + ' 步，不能与 action 同时使用' }
  }
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]
    const at = path + '[' + i + ']'
    if (!isPlainGenUiObject(step) || !Object.hasOwn(step, 'type')) return { path: at, message: '动作需要 type' }
    const local = step.type === 'setState'
    const fields = local ? ['type', 'patch'] : ['type', 'toolName', 'args', 'resultKey']
    fields.push('when')
    const when = typeof step.when === 'string' ? step.when.trim().replace(/^\{\{([^{}]+)\}\}$/, '$1') : undefined
    if (step.when !== undefined && (!when || !isGenUiExprSyntaxValid(when))) {
      return { path: at + '.when', message: 'when 需要有效的布尔表达式' }
    }
    const extra = Object.keys(step).find(key => !fields.includes(key))
    if (extra !== undefined) return { path: at + '.' + extra, message: '未知动作属性' }
    const field = local ? 'patch' : 'args'
    let data: unknown
    try {
      if (step[field] !== undefined) data = resolveData(step[field], null)
    } catch {
      return { path: at + '.' + field, message: '参数无效、绑定不完整或超过 8 KiB' }
    }
    if (local) {
      if (!isPlainGenUiObject(data) || !Object.keys(data).length || !Object.keys(data).every(validKey)) {
        return { path: at + '.patch', message: 'setState 需要非空的状态字段对象' }
      }
      snapshot.push({ type: 'setState', patch: data, when })
      continue
    }
    if (step.type !== 'query' && step.type !== 'mutation') return { path: at + '.type', message: '未知动作类型' }
    if (!validName(step.toolName) || (tools && !handler(tools, { type: step.type, toolName: step.toolName }))) {
      return { path: at + '.toolName', message: '工具名无效或未注册' }
    }
    if (data !== undefined && !isPlainGenUiObject(data)) return { path: at + '.args', message: '工具参数必须为对象' }
    if (step.resultKey !== undefined && !validKey(step.resultKey)) return { path: at + '.resultKey', message: '结果字段名无效' }
    snapshot.push({ type: step.type, toolName: step.toolName, args: data, resultKey: step.resultKey, when })
  }
  return snapshot
}

// Copy values at the host boundary. Only interpret bindings in the original
// template, never in returned strings or data supplied by a user.
// null checks the template before dispatch, undefined copies literal host data.
function resolveData(input: unknown, scope?: GenUiState | null): unknown {
  let budget = GEN_UI_MAX_SUBMIT_BYTES
  function visit(value: unknown, depth: number, bind: boolean): unknown {
    if (depth > 16 || --budget < 0) throw Error()
    if (typeof value === 'string') {
      if (bind && (value.includes('{{') || value.includes('}}'))) {
        const match = /^\{\{([^{}]+)\}\}$/.exec(value)
        if (!match || !match[1].trim() || match[1].trim().length > GEN_UI_MAX_EXPR_CHARS || scope === undefined) throw Error()
        if (scope === null) return value
        const result = evaluateGenUiExprDetailed(match[1], scope)
        if (!result.ok) throw Error()
        return visit(result.value, depth, false)
      }
      budget -= value.length
      if (budget < 0) throw Error()
      return value
    }
    if (value === null || typeof value === 'boolean' || Number.isFinite(value)) return value
    if (Array.isArray(value)) return Array.from(value, item => visit(item, depth + 1, bind))
    if (!isPlainGenUiObject(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw Error()
    const out: GenUiState = {}
    for (const [key, item] of Object.entries(value)) {
      budget -= key.length
      if (FORBIDDEN_GEN_UI_KEYS.has(key)) throw Error()
      out[key] = visit(item, depth + 1, bind)
    }
    return out
  }
  const data = visit(input, 0, scope !== undefined)
  if (new TextEncoder().encode(JSON.stringify(data)).length > GEN_UI_MAX_SUBMIT_BYTES) throw Error()
  return data
}

export interface GenUiDataSource {
  toolName: string
  resultKey: string
  args?: GenUiState
  /** Omit to load only when the bound arguments change. */
  refreshMs?: number
}

export type GenUiDataSourcePlan =
  | { ok: false; message: string }
  | { ok: true; key: string; load: (signal: AbortSignal, fresh?: boolean) => Promise<GenUiState> }

function queryKey({ toolName, args, buttonId, stepIndex }: Omit<GenUiActionRequest, 'signal'>) {
  return JSON.stringify([toolName, buttonId, stepIndex, args])
}

async function queryValue(call: GenUiActionHandler, request: GenUiActionRequest, cache?: GenUiQueryCache, fresh = false) {
  const load = async (signal: AbortSignal) => {
    signal.throwIfAborted()
    const result = await call({ ...request, signal })
    signal.throwIfAborted()
    return resolveData(result)
  }
  if (!cache) return load(request.signal)
  return cache.read(queryKey(request), call, request.signal, fresh, async signal => JSON.stringify(await load(signal)))
}

/** Host-only read. Preparing the request never calls the handler. */
export function prepareGenUiDataSource(source: GenUiDataSource, tools: GenUiTools, scope: GenUiState,
  cardId: string): GenUiDataSourcePlan {
  const { toolName, resultKey, refreshMs } = source
  const step = { type: 'query' as const, toolName }
  const call = validName(toolName) && handler(tools, step)
  if (!call || !validKey(resultKey) || (refreshMs !== undefined &&
      (!Number.isInteger(refreshMs) || refreshMs < 1000 || refreshMs > 2147483647))) {
    return { ok: false, message: '查询工具、结果字段或刷新间隔无效' }
  }
  try {
    const args = resolveData(source.args === undefined ? {} : source.args, scope)
    if (!isPlainGenUiObject(args)) throw Error()
    const request = { toolName, args, buttonId: cardId, stepIndex: -1 }
    const key = JSON.stringify([resultKey, queryKey(request)])
    return {
      ok: true, key,
      async load(signal, fresh = false) {
        if (handler(tools, step) !== call) throw Error('查询工具已更换')
        const value = await queryValue(call, { ...request, args: resolveData(args) as GenUiState, signal },
          tools.queryCache, fresh)
        signal.throwIfAborted()
        return { [resultKey]: value }
      },
    }
  } catch {
    return { ok: false, message: '数据源参数无效，暂时无法查询' }
  }
}

export function prepareGenUiActions(spec: GenUiSpec, buttonId: string, tools: GenUiTools = {}): GenUiActionPlan {
  const element = spec.elements[buttonId]
  const path = propsPath(buttonId)
  if (element?.type !== 'Button' || !element.props || spec.truncations?.some(item => under(item.path, path) || under(item.path, 'state'))) {
    return { ok: false, path, message: '动作按钮缺失或参数已截断' }
  }
  const steps = readActionSteps(element.props, path + '.actions', tools)
  if (!Array.isArray(steps)) return { ok: false, ...steps }
  const hasMutation = steps.some(step => step.type === 'mutation')
  return {
    ok: true,
    hasMutation,
    async run(state, signal = new AbortController().signal) {
      const patch: GenUiState = {}
      let executed = false
      let mutationStarted = false
      for (const [stepIndex, step] of steps.entries()) {
        try {
          signal.throwIfAborted()
          const { scope } = evaluateGenUiComputedDetailed(spec.computed, { ...state, ...patch })
          if (step.when) {
            const guard = evaluateGenUiExprDetailed(step.when, scope)
            if (!guard.ok || typeof guard.value !== 'boolean') throw Error()
            if (!guard.value) continue
          }
          executed = true
          if (step.type === 'setState') {
            Object.assign(patch, resolveData(step.patch, scope))
            continue
          }
          const call = handler(tools, step)
          if (!call) throw Error()
          const args = resolveData(step.args ?? {}, scope) as GenUiState
          const request = { toolName: step.toolName, args, buttonId, stepIndex, signal }
          if (step.type === 'query' && step.resultKey) {
            patch[step.resultKey] = await queryValue(call, request, hasMutation ? undefined : tools.queryCache)
          } else {
            const cache = step.type === 'mutation' ? tools.queryCache : undefined
            if (step.type === 'mutation') mutationStarted = true
            cache?.clear()
            try {
              const value = await call(request)
              if (step.resultKey) patch[step.resultKey] = resolveData(value)
            } finally {
              cache?.clear()
            }
          }
          signal.throwIfAborted()
        } catch {
          const reason = signal.aborted ? '操作已取消' : '第 ' + (stepIndex + 1) + ' 步执行失败'
          const message = mutationStarted ? reason + '。外部数据可能已更新，请核对后再重试。' : reason
          return { ok: false, stepIndex, message }
        }
      }
      if (!executed) return { ok: true, patch, skipped: 'all' }
      if (hasMutation && !mutationStarted) return { ok: true, patch, skipped: 'mutations' }
      return { ok: true, patch }
    },
  }
}
