import { useEffect, useMemo, useReducer, useState } from 'react'
import {
  evaluateGenUiComputedDetailed, prepareGenUiDataSource, type GenUiDataSource,
  type GenUiState, type GenUiTools, type PresentGenUi,
} from '@yitom/genui-core'

interface Snapshot {
  key: string
  tools: GenUiTools
  patch?: GenUiState
  error?: string
}

/** Only the host can attach a read. Never feed a response into its own input or persisted state. */
export function useGenUiDataSource(source: GenUiDataSource | undefined, tools: GenUiTools | undefined,
  result: PresentGenUi, state: GenUiState, paused: boolean) {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [revision, refresh] = useReducer((n: number) => n + 1, 0)
  const plan = useMemo(() => {
    if (!source || paused) return
    if (result.spec.truncations?.some(({ path }) => /^state(?:$|\.|\[)/.test(path))) {
      return { ok: false as const, message: '查询参数可能不完整，已停止加载' }
    }
    const { scope } = evaluateGenUiComputedDetailed(result.spec.computed, state)
    return prepareGenUiDataSource(source, tools ?? {}, scope, result.id)
  }, [source, paused, result.id, result.spec, state, tools])
  const key = plan?.ok ? plan.key : undefined
  const refreshMs = source?.refreshMs

  useEffect(() => {
    if (!plan?.ok || !tools) {
      setSnapshot(undefined)
      return
    }
    const request = plan
    const registry = tools
    const controller = new AbortController()
    const { signal } = controller
    let timer: ReturnType<typeof setTimeout> | undefined
    let running = false
    let started = false

    async function read(fresh: boolean) {
      if (signal.aborted || document.hidden || running) return
      running = started = true
      try {
        const patch = await request.load(signal, fresh)
        if (!signal.aborted) setSnapshot({ key: request.key, tools: registry, patch })
      } catch {
        if (signal.aborted) return
        setSnapshot(previous => {
          const patch = previous?.key === request.key && previous.tools === tools ? previous.patch : undefined
          const error = patch ? '刷新失败，当前显示上次成功获取的数据' : '数据加载失败'
          return { key: request.key, tools: registry, patch, error }
        })
      } finally {
        running = false
        if (!signal.aborted && !document.hidden && refreshMs) {
          timer = setTimeout(() => void read(true), refreshMs)
        }
      }
    }
    function onVisibilityChange() {
      clearTimeout(timer)
      if (!started || refreshMs) void read(started)
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    void read(false)
    return () => {
      controller.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
    // The key contains the card, tool, result field and resolved arguments.
    // Unrelated edits must not restart the request or reset the polling clock.
  }, [key, tools, refreshMs, revision])

  const current = snapshot && snapshot.key === key && snapshot.tools === tools ? snapshot : undefined
  const viewState = useMemo(() => current?.patch ? { ...state, ...current.patch } : state, [state, current?.patch])
  return { viewState, refresh, key, loading: !!key && !current, error: plan && !plan.ok ? plan.message : current?.error }
}
