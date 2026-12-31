import { Component, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useGenUiDataSource } from './data-source.js'
import { RecoveryContext, recoverFields } from '../recovery.js'
import { LayoutGrid, PanelRightOpen } from 'lucide-react'
import {
  GEN_UI_MAX_SUBMIT_BYTES,
  prepareGenUiActions,
  normalizeGenUiSelections,
  type GenUiChrome,
  type GenUiElement,
  type GenUiSpec,
  type PresentGenUi,
} from '@yitom/genui-core'
import { ArtifactZoomSurface } from '../primitives/artifact-zoom-surface.js'
import { Button } from '../primitives/button.js'
import { cn } from '../primitives/cn.js'
import {
  RESULT_CARD_HEADER,
  RESULT_CARD_ICON,
  RESULT_CARD_SUMMARY,
  resultCardClassName,
} from '../primitives/result-card.js'
import { DEFAULT_GEN_UI_CATALOG } from './gen-ui-catalog.js'
import { CalloutComp } from './gen-ui-display-components.js'
import { evaluateGenUiComputed, evaluateGenUiComputedDetailed, evaluateGenUiCondition, resolveGenUiValue } from '@yitom/genui-core/expression'
import { firstInvalidField, ShowValidation } from './form-validation.js'
import { TableViews, useCardTableViews } from './table-view.js'
import { useGenUiScope } from '../scope.js'
import {
  collectInitialGenUiState,
  type GenUiCardProps,
  type GenUiCatalog,
  type GenUiRuntimeContext,
  type GenUiState,
  type GenUiToolCallResult,
} from './gen-ui-types.js'

const MAX_RENDER_DEPTH = 16
const EMPTY_SHARED_STATE: Record<string, unknown> = Object.freeze({})

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function resolveGenUiValueDeep(value: unknown, scope: Record<string, unknown>, depth = 0): unknown {
  if (depth > 8) return value
  if (typeof value === 'string') return resolveGenUiValue(value, scope)
  if (Array.isArray(value)) return value.map((item) => resolveGenUiValueDeep(item, scope, depth + 1))
  if (isPlainRecord(value)) {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      out[k] = resolveGenUiValueDeep(v, scope, depth + 1)
    }
    return out
  }
  return value
}

function collectFieldLabels(spec: GenUiSpec): Map<string, string> {
  const labels = new Map<string, string>()
  for (const [elId, el] of Object.entries(spec.elements)) {
    const p = el.props ?? {}
    const fieldId = typeof p.id === 'string' && p.id.trim() ? p.id.trim() : elId
    if (typeof p.label === 'string' && p.label.trim()) {
      labels.set(fieldId, p.label.trim())
    }
  }
  return labels
}

type BoundaryProps = { children: ReactNode, elementType?: string }

class GenUiErrorBoundary extends Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidUpdate(previous: BoundaryProps, previousState: { failed: boolean }) {
    // New streamed props or a state update may repair the failing renderer.
    if (previousState.failed && this.state.failed && previous.children !== this.props.children) {
      this.setState({ failed: false })
    }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <p role="status" className="rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-2 text-xs text-muted-foreground wrap-anywhere">
        {this.props.elementType ? '组件 ' + this.props.elementType + ' 暂时无法显示。' : '暂时无法渲染交互卡片。'}
      </p>
    )
  }
}

function UnknownGenUiElement({ type, children }: { type: string; children?: ReactNode }) {
  return (
    <div
      className="rounded-lg border border-dashed border-border/60 bg-muted/25 px-2.5 py-2 text-[11px] text-muted-foreground"
      data-testid="gen-ui-unknown"
    >
      <p className="font-mono text-[10px]">未注册组件：{type}（已容错跳过）</p>
      {children ? <div className="mt-1.5 space-y-1.5">{children}</div> : null}
    </div>
  )
}

function renderGenUiElement(
  elementId: string,
  elements: Record<string, GenUiElement>,
  catalog: GenUiCatalog,
  runtime: GenUiRuntimeContext,
  visiting: Set<string>,
  depth: number,
): ReactNode {
  if (depth > MAX_RENDER_DEPTH || visiting.has(elementId)) return null
  if (!Object.hasOwn(elements, elementId)) return null
  const el = elements[elementId]
  if (!el) return null

  const cond =
    el.visibleWhen ?? (typeof el.props?.visibleWhen === 'string' ? el.props.visibleWhen : undefined)
  if (cond && !evaluateGenUiCondition(cond, runtime.resolvedState)) return null

  const nextVisiting = new Set(visiting)
  nextVisiting.add(elementId)

  const childIds = Array.isArray(el.children) ? el.children : []
  // Keep later siblings in their declared grid cells as out-of-order JSONL arrives.
  // Limit speculative layout to three rows of a four-column grid.
  let pending = 0
  const reserve = runtime.streaming && (el.type === 'Grid' || el.type === 'Stack')
  const childNodes: ReactNode[] = childIds.map((cid, index) => {
    if (reserve && !Object.hasOwn(elements, cid) && pending++ < 12) {
      return <div key={'pending:' + index} data-gen-ui-pending="" aria-hidden="true"
        className="min-h-16 min-w-0 flex-1 rounded-xl bg-muted/45 motion-safe:animate-pulse" />
    }
    return renderGenUiElement(cid, elements, catalog, runtime, nextVisiting, depth + 1)
  })

  const Comp = Object.hasOwn(catalog, el.type) ? catalog[el.type] : undefined
  if (!Comp) {
    return (
      <UnknownGenUiElement key={elementId} type={el.type}>
        {childNodes.length > 0 ? childNodes : undefined}
      </UnknownGenUiElement>
    )
  }

  const rendered = (
    <Comp
      key={elementId}
      id={elementId}
      props={el.props ?? {}}
      childNodes={childNodes}
      runtime={runtime}
    >
      {childNodes.length > 0 ? childNodes : undefined}
    </Comp>
  )
  if (Comp === DEFAULT_GEN_UI_CATALOG[el.type]) return rendered
  return (
    <GenUiErrorBoundary key={elementId} elementType={el.type}>
      {rendered}
    </GenUiErrorBoundary>
  )
}

/** 自带边框与容器背景的根组件：在 minimal 轻壳下不额外套外边框，消除双层套娃。 */
const SELF_FRAMED_GEN_UI_TYPES = new Set([
  'Card',
  'Stepper',
  'Accordion',
  'Compare',
  'Matrix',
  'Table',
  'Chart',
  'Diagram',
  'SvgVisual',
  'Tree',
  'Quiz',
  'CodeBlock',
  'Metric',
])

/**
 * 判定根组件在 minimal 轻壳下是否已自带边框（免套外层卡片壳）：
 * - 根本身属于 SELF_FRAMED_GEN_UI_TYPES；
 * - 或根为 Grid 且所有直接子节点均已加载并属于 SELF_FRAMED_GEN_UI_TYPES（如多列 Card / Metric 宫格）。
 */
function isSelfFramedRootElement(
  rootEl: GenUiElement | undefined,
  elements: Record<string, GenUiElement>,
  framedTypes?: ReadonlySet<string>,
): boolean {
  const hasFrame = (type: string) => SELF_FRAMED_GEN_UI_TYPES.has(type) || framedTypes?.has(type)
  if (!rootEl) return false
  if (hasFrame(rootEl.type)) return true
  if (rootEl.type === 'Grid' && rootEl.children && rootEl.children.length > 0) {
    return rootEl.children.every((cid) => {
      const child = elements[cid]
      return Boolean(child && hasFrame(child.type))
    })
  }
  return false
}

/**
 * 声明式扁平树 Generative UI 卡片（Track A）：
 * 零 eval、跨模型友好、支持 33 个内置组件 + 14 种零依赖 SVG 图表 + 宿主 `catalog` 扩展槽。
 */
export function GenUiCard(props: GenUiCardProps) {
  // Local state and in-flight actions belong to one card, even when the host reuses its slot.
  return <GenUiCardInstance key={props.result.id} {...props} />
}

function GenUiCardInstance({
  result,
  streaming = false,
  prompting,
  initialState: externalInitialState,
  strictComputed = false,
  onStateChange,
  catalog,
  onSubmit,
  onCallTool,
  tools,
  dataSource,
  onAction,
  renderHeaderActions,
  onOpenInPane,
  renderMermaid,
  chrome,
  bare = false,
  zoomable,
  framedTypes,
  className,
}: GenUiCardProps) {
  const effectiveChrome: GenUiChrome = bare ? 'bare' : (chrome ?? result.chrome ?? 'card')
  const enableZoom = (zoomable ?? effectiveChrome !== 'bare') && !streaming && typeof document !== 'undefined'
  const baseInitialState = useMemo(() => collectInitialGenUiState(result.spec), [result.spec])
  const mergedInitialState = useMemo(
    () =>
      externalInitialState
        ? { ...baseInitialState, ...externalInitialState }
        : baseInitialState,
    [baseInitialState, externalInitialState],
  )
  const externalInitialStateRef = useRef(externalInitialState)
  externalInitialStateRef.current = externalInitialState
  const mergedInitialStateRef = useRef(mergedInitialState)
  mergedInitialStateRef.current = mergedInitialState
  const recovery = useContext(RecoveryContext)
  const [state, setState] = useState<GenUiState>(() =>
    recoverFields(recovery?.current, result.id, result.spec.sharedScope, mergedInitialState))
  useLayoutEffect(() => {
    if (recovery) recovery.current = { id: result.id, scope: result.spec.sharedScope, defaults: mergedInitialState, state }
  }, [recovery, result.id, result.spec.sharedScope, mergedInitialState, state])
  const tableViews = useCardTableViews(result.spec.elements)
  const scopeStore = useGenUiScope()
  const sharedScopeName = result.spec.sharedScope?.trim() || undefined
  const activeScope = sharedScopeName && scopeStore ? scopeStore : null

  const prevBaseInitialStateRef = useRef(baseInitialState)
  useEffect(() => {
    const prevBase = prevBaseInitialStateRef.current
    const updatedKeys: Array<[string, unknown]> = []
    for (const [k, v] of Object.entries(baseInitialState)) {
      // JSON normalization clones arrays and records. An unchanged default must
      // not undo a user selection when another element receives a patch.
      if (Object.is(prevBase[k], v)) continue
      if (v && typeof v === 'object' && JSON.stringify(prevBase[k]) === JSON.stringify(v)) continue
      // 仅在流式水合期优先保留持久化恢复值；非流式期视为 patch_ui 下发的新值，直接覆盖生效
      const ext = streaming ? externalInitialStateRef.current?.[k] : undefined
      updatedKeys.push([k, ext !== undefined ? ext : v])
    }
    prevBaseInitialStateRef.current = baseInitialState
    if (updatedKeys.length > 0) {
      const patch = Object.fromEntries(updatedKeys)
      setState((prev) => ({ ...prev, ...patch }))
      if (activeScope && sharedScopeName) {
        // Hydration only fills gaps. A subsequent model change wins for its keys.
        if (streaming) activeScope.seedDefaults(sharedScopeName, patch)
        else activeScope.patchScope(sharedScopeName, patch)
      }
    }
  }, [baseInitialState, streaming, activeScope, sharedScopeName])

  const subscribeSharedScope = useCallback(
    (onStoreChange: () => void) =>
      activeScope && sharedScopeName ? activeScope.subscribe(sharedScopeName, onStoreChange) : () => {},
    [activeScope, sharedScopeName],
  )
  const getSharedScopeSnapshot = useCallback(
    () => (activeScope && sharedScopeName ? activeScope.getSnapshot(sharedScopeName) : EMPTY_SHARED_STATE),
    [activeScope, sharedScopeName],
  )
  const sharedScopeState = useSyncExternalStore(
    subscribeSharedScope,
    getSharedScopeSnapshot,
    getSharedScopeSnapshot,
  )

  useEffect(() => {
    if (!activeScope || !sharedScopeName) return
    if (Object.keys(mergedInitialStateRef.current).length > 0) {
      activeScope.seedDefaults(sharedScopeName, mergedInitialStateRef.current)
    }
  }, [activeScope, sharedScopeName])

  const effectiveState = useMemo<GenUiState>(
    () => (activeScope && sharedScopeName ? { ...state, ...sharedScopeState } : state),
    [activeScope, sharedScopeName, state, sharedScopeState],
  )

  const { viewState, refresh, key: queryKey, loading, error: queryError } = useGenUiDataSource(
    dataSource, tools, result, effectiveState, Boolean(streaming || prompting),
  )
  const { scope: resolvedState, diagnostics: calculationErrors } = useMemo(
    () => strictComputed
      ? evaluateGenUiComputedDetailed(result.spec.computed, viewState)
      : { scope: evaluateGenUiComputed(result.spec.computed, viewState), diagnostics: [] },
    [result.spec.computed, viewState, strictComputed],
  )
  const dirtyRef = useRef(false)
  const onStateChangeRef = useRef(onStateChange)
  onStateChangeRef.current = onStateChange
  useEffect(() => {
    if (!dirtyRef.current) return
    dirtyRef.current = false
    onStateChangeRef.current?.(effectiveState, resolvedState)
  }, [effectiveState, resolvedState])
  const fieldLabels = useMemo(() => collectFieldLabels(result.spec), [result.spec])
  const submittingRef = useRef(false)
  const [submitting, setSubmitting] = useState(false)
  const [submittingButtonId, setSubmittingButtonId] = useState<string | null>(null)
  const [submittedButtonId, setSubmittedButtonId] = useState<string | null>(null)
  const submittedTimerRef = useRef<number | null>(null)
  const callingToolRef = useRef(false)
  const [callingToolButtonId, setCallingToolButtonId] = useState<string | null>(null)
  const fields = useRef<HTMLDivElement>(null)
  const [showValidation, setShowValidation] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const mountedRef = useRef(false)
  useLayoutEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (submittedTimerRef.current !== null) {
        window.clearTimeout(submittedTimerRef.current)
      }
    }
  }, [])

  const mergedCatalog = useMemo<GenUiCatalog>(() => {
    return catalog ? { ...DEFAULT_GEN_UI_CATALOG, ...catalog } : DEFAULT_GEN_UI_CATALOG
  }, [catalog])

  const setField = useCallback((id: string, value: unknown) => {
    if (streaming) return
    dirtyRef.current = true
    setState((prev) => ({ ...prev, [id]: value }))
    if (activeScope && sharedScopeName) {
      activeScope.patchScope(sharedScopeName, { [id]: value })
    }
  }, [activeScope, sharedScopeName, streaming])

  const updateField = useCallback((id: string, update: (previous: unknown) => unknown) => {
    if (streaming) return
    if (activeScope && sharedScopeName) {
      const snapshot = activeScope.getSnapshot(sharedScopeName)
      setField(id, update(Object.hasOwn(snapshot, id) ? snapshot[id] : state[id]))
      return
    }
    dirtyRef.current = true
    setState(prev => ({ ...prev, [id]: update(prev[id]) }))
  }, [activeScope, sharedScopeName, setField, state, streaming])

  const resetState = useCallback(() => {
    if (streaming) return
    dirtyRef.current = true
    tableViews.clear()
    setShowValidation(false)
    setSubmittedButtonId(null)
    setState(mergedInitialState)
    if (activeScope && sharedScopeName) {
      activeScope.resetScope(sharedScopeName, mergedInitialState)
    }
    setSubmitError(null)
  }, [activeScope, mergedInitialState, sharedScopeName, streaming, tableViews])

  const patchState = useCallback((patch: Record<string, unknown>) => {
    if (streaming) return
    dirtyRef.current = true
    setState((prev) => ({ ...prev, ...patch }))
    if (activeScope && sharedScopeName) {
      activeScope.patchScope(sharedScopeName, patch)
    }
    setSubmitError(null)
  }, [activeScope, sharedScopeName, streaming])

  const activeActions = useRef<AbortController | null>(null)
  // A changed input, scope, source or host cannot inherit pending writes.
  useLayoutEffect(() => {
    if (activeActions.current) {
      activeActions.current = null
      callingToolRef.current = false
      setCallingToolButtonId(null)
    }
    return () => activeActions.current?.abort()
  }, [result.spec, tools, effectiveState, streaming, prompting, activeScope, queryKey])

  const runActions = useCallback(async (buttonId: string) => {
    if (streaming || prompting || submittingRef.current || callingToolRef.current) return false
    const plan = prepareGenUiActions(result.spec, buttonId, tools)
    if (!plan.ok) return false
    if (plan.hasMutation) {
      const invalid = firstInvalidField(fields.current)
      setShowValidation(Boolean(invalid))
      if (invalid) {
        setSubmitError(null)
        invalid.focus()
        return false
      }
    }
    const controller = new AbortController()
    activeActions.current = controller
    callingToolRef.current = true
    setCallingToolButtonId(buttonId)
    setSubmitError(null)
    try {
      const outcome = await plan.run(viewState, controller.signal)
      if (controller.signal.aborted || !mountedRef.current) return false
      if (outcome.ok && outcome.skipped === 'all') return 'skipped' as const
      if (plan.hasMutation && dataSource && (!outcome.ok || !outcome.skipped)) refresh()
      if (!outcome.ok) {
        setSubmitError(outcome.message)
        return false
      }
      if (Object.keys(outcome.patch).length) patchState(outcome.patch)
      return true
    } finally {
      if (activeActions.current === controller && mountedRef.current) {
        activeActions.current = null
        callingToolRef.current = false
        setCallingToolButtonId(null)
      }
    }
  }, [dataSource, viewState, patchState, prompting, refresh, result.spec, streaming, tools])

  const submit = useCallback(
    async (extraPayload?: Record<string, unknown>, buttonLabel?: string, buttonId?: string) => {
      if (streaming || prompting || submittingRef.current || activeActions.current || !onSubmit) return
      const invalid = firstInvalidField(fields.current)
      setShowValidation(Boolean(invalid))
      if (invalid) {
        setSubmitError(null)
        setSubmittedButtonId(null)
        invalid.focus()
        return
      }
      const selections = normalizeGenUiSelections({ ...effectiveState, ...extraPayload })
      if (new TextEncoder().encode(JSON.stringify(selections)).length > GEN_UI_MAX_SUBMIT_BYTES) {
        setSubmitError('提交数据超过 8KiB，请精简选项后重试')
        return
      }
      setSubmitError(null)
      const activeButtonId = buttonId ?? '__submit__'
      submittingRef.current = true
      setSubmitting(true)
      setSubmittingButtonId(activeButtonId)
      setSubmittedButtonId(null)
      if (submittedTimerRef.current !== null) {
        window.clearTimeout(submittedTimerRef.current)
        submittedTimerRef.current = null
      }
      try {
        await onSubmit({ result, state: effectiveState, fieldLabels, extraPayload, buttonLabel })
        if (!mountedRef.current) return
        setSubmittedButtonId(activeButtonId)
        submittedTimerRef.current = window.setTimeout(() => {
          submittedTimerRef.current = null
          setSubmittedButtonId(null)
        }, 1800)
      } catch {
        if (mountedRef.current) setSubmitError('提交失败，请重试')
      } finally {
        submittingRef.current = false
        setSubmitting(false)
        setSubmittingButtonId(null)
      }
    },
    [effectiveState, fieldLabels, onSubmit, prompting, result, streaming],
  )

  const callTool = useCallback<GenUiRuntimeContext['callTool']>(
    async (req) => {
      if (streaming || prompting || callingToolRef.current) return { ok: false }
      const rawArgs = resolveGenUiValueDeep(req.args ?? {}, resolvedState)
      const args = isPlainRecord(rawArgs) ? rawArgs : {}
      if (!onCallTool) {
        if (onAction) {
          onAction('callTool', {
            toolName: req.toolName,
            args,
            ...(req.resultKey ? { resultKey: req.resultKey } : {}),
          })
          return { ok: true, message: '已触发' }
        }
        if (onSubmit) {
          submit({ action: 'callTool', toolName: req.toolName, ...args }, req.buttonLabel, req.buttonId)
          return { ok: true }
        }
        return { ok: false }
      }
      callingToolRef.current = true
      setCallingToolButtonId(req.buttonId)
      setSubmitError(null)
      try {
        const res = await Promise.resolve(
          onCallTool({
            toolName: req.toolName,
            args,
            buttonId: req.buttonId,
            ...(req.resultKey ? { resultKey: req.resultKey } : {}),
            state: effectiveState,
            result,
          }),
        )
        // A shared scope outlives this card. Never write a late result into its siblings.
        if (!mountedRef.current) return { ok: false }
        if (isPlainRecord(res) && typeof res.error === 'string' && res.error.trim()) {
          setSubmitError(res.error.trim())
          return { ok: false }
        }
        const patch: Record<string, unknown> = {}
        const isEnvelope =
          isPlainRecord(res) &&
          ('statePatch' in res || 'value' in res || 'message' in res || 'error' in res)
        if (isPlainRecord(res) && isPlainRecord(res.statePatch)) {
          Object.assign(patch, res.statePatch)
        }
        if (req.resultKey) {
          if (isPlainRecord(res) && 'value' in res) {
            patch[req.resultKey] = res.value
          } else if (res !== undefined && !isEnvelope) {
            patch[req.resultKey] = res
          }
        }
        if (Object.keys(patch).length > 0) {
          patchState(patch)
        }
        const msg =
          isPlainRecord(res) && typeof (res as GenUiToolCallResult).message === 'string'
            ? (res as GenUiToolCallResult).message
            : '已完成'
        return { ok: true, message: msg }
      } catch (err) {
        setSubmitError(err instanceof Error && err.message ? err.message : '工具调用失败，请重试')
        return { ok: false }
      } finally {
        callingToolRef.current = false
        setCallingToolButtonId(null)
      }
    },
    [onAction, onCallTool, onSubmit, patchState, prompting, resolvedState, result, effectiveState, streaming, submit],
  )

  const runtime = useMemo<GenUiRuntimeContext>(
    () => ({
      result,
      state: effectiveState,
      resolvedState,
      streaming,
      disabled: Boolean(streaming) || Boolean(prompting) || submitting || callingToolButtonId !== null || !onSubmit,
      prompting: Boolean(prompting),
      submitting,
      submittingButtonId,
      submittedButtonId,
      hasToolCaller: Boolean(onCallTool),
      callingToolButtonId,
      setField,
      updateField,
      resetState,
      patchState,
      submit,
      callTool,
      tools,
      runActions,
      triggerAction: onAction,
      renderMermaid,
    }),
    [
      callTool,
      tools,
      runActions,
      callingToolButtonId,
      onAction,
      onCallTool,
      onSubmit,
      patchState,
      prompting,
      resetState,
      renderMermaid,
      resolvedState,
      result,
      setField,
      updateField,
      effectiveState,
      streaming,
      submit,
      submittedButtonId,
      submitting,
      submittingButtonId,
    ],
  )

  const elementCount = Object.keys(result.spec.elements).length
  const rootEl = result.spec.elements[result.spec.root]
  const isSelfFramedRoot = isSelfFramedRootElement(rootEl, result.spec.elements, framedTypes)
  const isPureChipsRoot = rootEl?.type === 'ActionChips'
  const partial = result.spec.truncations

  const innerContent = (
    <TableViews.Provider value={tableViews}>
      {!streaming && calculationErrors.length > 0 && (
        <div role="status" className="mb-2">
          <CalloutComp id="calculation-error" runtime={runtime} props={{
            tone: 'warning', title: '部分指标暂时无法计算',
            content: [...new Set(calculationErrors.map(issue => issue.message))].join('。'),
          }} />
        </div>
      )}
      {partial?.length ? (
        <div role="status" className="mb-2">
          <CalloutComp id="array-limit" runtime={runtime} props={{
            tone: 'warning',
            title: '数据不完整',
            content: partial.length === 1 ? partial[0].message
              : `有 ${partial.length} 组数据被截断。计算和筛选结果可能不完整。`,
          }} />
        </div>
      ) : null}
      {loading && <p role="status" className="mb-2 text-xs text-muted-foreground">正在加载数据…</p>}
      {queryError && <p role="alert" className="mb-2 text-xs text-destructive">{queryError}</p>}
      {submitError ? (
        <p role="alert" className="mb-2 text-xs text-destructive">
          {submitError}
        </p>
      ) : null}
      <GenUiErrorBoundary>
        {streaming && elementCount === 0 ? (
          <div className="space-y-2" data-testid="gen-ui-streaming-skeleton">
            <div className="h-3.5 w-1/3 animate-pulse rounded bg-muted/50 motion-reduce:animate-none" />
            <div className="h-9 w-full animate-pulse rounded-lg bg-muted/45 motion-reduce:animate-none" />
          </div>
        ) : (
          <div className="min-w-0" ref={fields} data-gen-ui-fields="">
            <ShowValidation.Provider value={showValidation}>
              {renderGenUiElement(
                result.spec.root,
                result.spec.elements,
                mergedCatalog,
                runtime,
                new Set<string>(),
                0,
              )}
            </ShowValidation.Provider>
          </div>
        )}
      </GenUiErrorBoundary>
    </TableViews.Provider>
  )

  const body = enableZoom ? (
    <ArtifactZoomSurface title={result.title}>{innerContent}</ArtifactZoomSurface>
  ) : (
    innerContent
  )

  const streamingDot = streaming ? (
    <span
      data-testid="gen-ui-streaming-footer"
      aria-label="正在生成"
      className="inline-block size-1.5 shrink-0 animate-pulse rounded-full bg-primary/70 motion-reduce:animate-none"
    />
  ) : null

  if (effectiveChrome === 'bare') {
    return (
      <div
        className={cn('@container relative min-w-0', className)}
        inert={streaming || undefined}
        aria-busy={streaming || undefined}
        data-gen-ui-chrome="bare"
        data-gen-ui-streaming={streaming ? 'true' : undefined}
        data-testid="gen-ui-card"
        data-present-id={result.id}
      >
        {streaming ? (
          <div
            data-testid="gen-ui-streaming-footer"
            aria-label="正在生成"
            className="pointer-events-none absolute -top-0.5 left-0 h-0.5 w-16 animate-pulse rounded-full bg-primary/45 motion-reduce:animate-none"
          />
        ) : null}
        {body}
      </div>
    )
  }

  const actionsNode =
    renderHeaderActions || onOpenInPane ? (
      <div
        className={cn(
          'flex shrink-0 items-center gap-1',
          effectiveChrome === 'minimal'
            ? 'opacity-80 transition-opacity sm:opacity-0 sm:group-hover/genui:opacity-100 sm:group-focus-within/genui:opacity-100'
            : '',
        )}
      >
        {renderHeaderActions ? renderHeaderActions({ result, state: effectiveState, resolvedState }) : null}
        {onOpenInPane ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 shrink-0 gap-1 px-1.5 text-[11px] text-muted-foreground hover:text-foreground"
            onClick={() => onOpenInPane(result)}
            title="在独立面板打开"
          >
            <PanelRightOpen className="size-3" />
            <span>展开面板</span>
          </Button>
        ) : null}
      </div>
    ) : null

  if (effectiveChrome === 'minimal') {
    const hasExplicitTitle = Boolean(result.title && result.title !== '交互视图')
    const showHeader =
      hasExplicitTitle || Boolean(result.summary) || Boolean(actionsNode) || streaming

    // 纯追问胶囊条且无标题/操作时直接零边框融入正文
    if (isPureChipsRoot && !hasExplicitTitle && !result.summary && !actionsNode) {
      return (
        <div
          className={cn('@container group/genui min-w-0', className)}
          data-gen-ui-chrome="minimal"
          data-gen-ui-streaming={streaming ? 'true' : undefined}
          data-testid="gen-ui-card"
          data-present-id={result.id}
        >
          {streamingDot ? <div className="mb-1 flex items-center">{streamingDot}</div> : null}
          <div className="min-w-0" inert={streaming || undefined} aria-busy={streaming || undefined}>
            {body}
          </div>
        </div>
      )
    }

    const headerRow = showHeader ? (
      <div
        className={cn(
          'flex min-w-0 items-center justify-between gap-2',
          isSelfFramedRoot ? 'px-0.5 pb-1.5' : 'pb-2',
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          {hasExplicitTitle ? (
            <h4 className="truncate text-xs font-semibold tracking-tight text-foreground/90">
              {result.title}
            </h4>
          ) : null}
          {result.summary ? (
            <span className="truncate text-[11px] text-muted-foreground">
              {hasExplicitTitle ? `· ${result.summary}` : result.summary}
            </span>
          ) : null}
          {streamingDot}
        </div>
        {actionsNode}
      </div>
    ) : null

    // 根组件本身已带边框/底色时，不再套第二层卡片壳，彻底消除双边框套娃
    if (isSelfFramedRoot) {
      return (
        <div
          className={cn('@container group/genui min-w-0 animate-result-card-in', className)}
          data-gen-ui-chrome="minimal"
          data-gen-ui-streaming={streaming ? 'true' : undefined}
          data-testid="gen-ui-card"
          data-present-id={result.id}
        >
          {headerRow}
          <div className="min-w-0" inert={streaming || undefined} aria-busy={streaming || undefined}>
            {body}
          </div>
        </div>
      )
    }

    return (
      <div
        className={cn(
          '@container group/genui min-w-0 rounded-xl border border-border/45 bg-card/50 px-3 py-2.5 animate-result-card-in',
          className,
        )}
        data-gen-ui-chrome="minimal"
        data-gen-ui-streaming={streaming ? 'true' : undefined}
        data-testid="gen-ui-card"
        data-present-id={result.id}
      >
        {headerRow}
        <div
          className="min-w-0 space-y-2"
          inert={streaming || undefined}
          aria-busy={streaming || undefined}
        >
          {body}
        </div>
      </div>
    )
  }

  return (
    <div
      className={cn('@container group/genui', resultCardClassName(className))}
      data-gen-ui-chrome="card"
      data-testid="gen-ui-card"
      data-present-id={result.id}
      data-gen-ui-streaming={streaming ? 'true' : undefined}
    >
      <div className={RESULT_CARD_HEADER}>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div className={RESULT_CARD_ICON}>
              <LayoutGrid className="size-3.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <h4 className="truncate text-xs font-semibold tracking-tight text-foreground">{result.title}</h4>
                {streamingDot}
              </div>
              {result.summary ? <p className={RESULT_CARD_SUMMARY}>{result.summary}</p> : null}
            </div>
          </div>
          {actionsNode}
        </div>
      </div>
      <div
        className="min-w-0 space-y-2 p-3"
        inert={streaming || undefined}
        aria-busy={streaming || undefined}
      >
        {body}
      </div>
    </div>
  )
}
