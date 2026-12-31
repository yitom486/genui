import { memo, useEffect, useId, useMemo, useRef, type ReactNode } from 'react'
import {
  applyPresentGenUiPatch, createGenUiStreamParser, rejectsGenUiTruncation, repairGenUiSpec, type GenUiStreamResult, toInlinePresentGenUi, type PresentGenUi,
  type GenUiTruncation, type GenUiRepair, type GenUiDiagnostic,
  type PresentGenUiPatchEnvelope, type GenUiChrome, type GenUiLimitOptions,
} from '@yitom/genui-core'
import { RecoveryContext, type CardCheckpoint } from './recovery.js'
import { cn } from './primitives/cn.js'
import { GenUiCard } from './gen-ui/gen-ui-card.js'
import type { GenUiCardProps } from './gen-ui/gen-ui-types.js'

export interface GenUiSourceDiagnostics {
  cardId: string
  closed: boolean
  failed: boolean
  rejected: boolean
  /** Original parser messages, before any patches. */
  parseDiagnostics: readonly GenUiDiagnostic[]
  /** Truncations still present after all successful patches. */
  truncations: readonly GenUiTruncation[]
  repairs: readonly GenUiRepair[]
  /** Zero-based indices into the host's original patches array. */
  patchErrors: readonly { index: number; message: string; diagnostics?: GenUiDiagnostic[] }[]
}

export interface GenUiSourceProps extends GenUiLimitOptions {
  cardId: string
  raw: string
  closed: boolean
  /** Apply conservative display repairs after the stream closes and patches are applied. */
  autoRepair?: boolean
  patches?: readonly PresentGenUiPatchEnvelope[]
  chrome?: GenUiChrome
  bare?: boolean
  className?: string
  /** Reports the unpatched parser result after React commits a preview. */
  onParseResult?: (result: GenUiStreamResult) => void
  /** Reports changes to committed diagnostics, including recovery. */
  onDiagnostics?: (snapshot: GenUiSourceDiagnostics) => void
  children: (result: PresentGenUi, title: string) => ReactNode
}

/** Render a fenced body after the host has removed its transport framing. */
export function GenUiSource({
  cardId, raw, closed, autoRepair, patches, chrome, bare, className, onParseResult, onDiagnostics, children, onArrayTruncation, onTruncation,
}: GenUiSourceProps) {
  // Supply cumulative input, never append deltas in render. React can replay or abandon renders.
  const checkpoint = useMemo<{ current?: CardCheckpoint }>(() => ({}), [cardId])
  // An empty open stream starts a replay. Closed malformed input instead
  // represents an edit that the user may undo.
  const replay = !closed && raw.length === 0
  useEffect(() => {
    if (replay) checkpoint.current = undefined
  }, [replay, checkpoint])
  const parser = useMemo(() => createGenUiStreamParser(), [cardId])
  const parsed = useMemo(() => parser.update(raw, { closed }), [parser, raw, closed])
  const lastReported = useRef<GenUiStreamResult | null>(null)
  useEffect(() => {
    if (!onParseResult || lastReported.current === parsed) return
    lastReported.current = parsed
    onParseResult(parsed)
  }, [onParseResult, parsed])

  const relevantPatches = patches?.some(patch => patch.targetId === cardId) ? patches : undefined
  const { present, repairs, patchErrors } = useMemo(() => {
    let cur = toInlinePresentGenUi(cardId, parsed)
    const patchErrors: GenUiSourceDiagnostics['patchErrors'][number][] = []
    if (!cur) return { present: cur, repairs: [], patchErrors }
    for (const [index, patchEnv] of (relevantPatches ?? []).entries()) {
      if (patchEnv.targetId !== cardId) continue
      const applied = applyPresentGenUiPatch(cur, patchEnv)
      if (applied.ok) cur = applied.value
      else patchErrors.push({ index, message: applied.error, diagnostics: applied.diagnostics })
    }
    if (!autoRepair || !closed) return { present: cur, repairs: [], patchErrors }
    const { spec, repairs } = repairGenUiSpec(cur.spec)
    return { present: spec === cur.spec ? cur : { ...cur, spec }, repairs, patchErrors }
  }, [cardId, parsed, relevantPatches, autoRepair, closed])

  // Evaluate the final snapshot so a later patch can supply complete data.
  const truncations = present?.spec.truncations
  const rejected = truncations?.some(issue => rejectsGenUiTruncation({ onArrayTruncation, onTruncation }, issue)) ?? false
  const lastDiagnostics = useRef<string | null>(null)
  useEffect(() => {
    if (!onDiagnostics) {
      lastDiagnostics.current = null
      return
    }
    const snapshot: GenUiSourceDiagnostics = {
      cardId, closed, failed: parsed.failed, rejected, parseDiagnostics: parsed.diagnostics,
      truncations: truncations ?? [], repairs, patchErrors,
    }
    // Hosts may recreate callbacks and patch arrays in response to this event.
    const signature = JSON.stringify(snapshot)
    if (signature === lastDiagnostics.current) return
    lastDiagnostics.current = signature
    onDiagnostics(snapshot)
  }, [cardId, closed, parsed, rejected, truncations, repairs, patchErrors, onDiagnostics])

  if (parsed.failed || rejected) {
    return (
      <div
        role="status"
        data-testid="gen-ui-inline-error"
        className={cn(
          'rounded-xl border border-border/60 bg-card px-3 py-2 text-xs text-muted-foreground',
          className,
        )}
      >
        {rejected ? '数据不完整，已停止展示。请减少数据量后重试。' : '暂时无法渲染交互卡片。'}
      </div>
    )
  }

  if (!present) {
    const resolvedSkeletonChrome: GenUiChrome = bare ? 'bare' : (chrome ?? parsed.chrome ?? 'minimal')
    if (resolvedSkeletonChrome === 'bare') {
      return (
        <div
          data-testid="gen-ui-inline-skeleton"
          aria-busy="true"
          className={cn('space-y-2 py-1', className)}
        >
          <div className="h-3.5 w-1/3 animate-pulse rounded bg-muted/50 motion-reduce:animate-none" />
          <div className="h-8 w-full animate-pulse rounded-lg bg-muted/40 motion-reduce:animate-none" />
        </div>
      )
    }
    return (
      <div
        data-testid="gen-ui-inline-skeleton"
        aria-busy="true"
        className={cn(
          '@container rounded-xl border border-border/45 bg-card/50 px-3 py-2.5 space-y-2',
          className,
        )}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <h4 className="truncate text-xs font-semibold tracking-tight text-foreground/90">
            {parsed.title}
          </h4>
          {parsed.summary ? (
            <span className="truncate text-[11px] text-muted-foreground">· {parsed.summary}</span>
          ) : null}
          <span
            aria-label="正在生成"
            className="inline-block size-1.5 shrink-0 animate-pulse rounded-full bg-primary/70 motion-reduce:animate-none"
          />
        </div>
        <div className="h-9 w-full animate-pulse rounded-lg bg-muted/45 motion-reduce:animate-none" />
      </div>
    )
  }

  return (
    <RecoveryContext.Provider key={cardId} value={checkpoint}>
      {children(present, parsed.title)}
    </RecoveryContext.Provider>
  )
}

export interface GenUIProps extends Omit<GenUiCardProps, 'result'>, GenUiLimitOptions {
  source: string
  onParseResult?: GenUiSourceProps['onParseResult']
  onDiagnostics?: GenUiSourceProps['onDiagnostics']
  cardId?: string
  /** Apply conservative display repairs after the stream closes and patches are applied. */
  autoRepair?: boolean
  patches?: readonly PresentGenUiPatchEnvelope[]
}

const PreviewCard = memo(GenUiCard)

/** A running stream is inert. Pass the accumulated JSONL source on each update. */
export function GenUI({ source, cardId, autoRepair, patches, onParseResult, onDiagnostics, onArrayTruncation, onTruncation, streaming = false, ...props }: GenUIProps) {
  const fallbackId = useId()
  return (
    <GenUiSource cardId={cardId ?? fallbackId} raw={source} closed={!streaming}
      onArrayTruncation={onArrayTruncation} onTruncation={onTruncation}
      autoRepair={autoRepair} patches={patches} onParseResult={onParseResult} onDiagnostics={onDiagnostics}
      chrome={props.chrome} bare={props.bare} className={props.className}>
      {(result) => <PreviewCard {...props} result={result} streaming={streaming}
        renderHeaderActions={streaming ? undefined : props.renderHeaderActions}
        onOpenInPane={streaming ? undefined : props.onOpenInPane}
        chrome={props.chrome ?? result.chrome ?? 'minimal'} />}
    </GenUiSource>
  )
}
