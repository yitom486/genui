import { useEffect, useId, useMemo, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  GitCommit,
  Info,
  Minus,
  RefreshCw,
} from 'lucide-react'
import { Button } from '../primitives/button.js'
import { useTableView } from './table-view.js'
import { cn } from '../primitives/cn.js'
import { cellText, progressValue, tableColumns, tableFilter, visibleRows } from './table-data.js'
import { MetricTrend } from './metric-trend.js'
import { GenUiChart, type GenUiChartSeries } from './gen-ui-chart.js'
import { chartSelectionKey, getGenUiRowTruncation, resolveGenUiMetric } from '@yitom/genui-core'
import { resolveGenUiValue } from '@yitom/genui-core/expression'
import { num, rNum, rStr, resolveRows, renderGenUiRichText, renderInlineFormattedText, str } from './gen-ui-helpers.js'
import type { GenUiComponentProps } from './gen-ui-types.js'

export function TextComp({ props, runtime }: GenUiComponentProps) {
  const content = rStr(props.content ?? props.text, runtime.resolvedState)
  const variant = str(props.variant, 'body')
  return (
    <div
      className={cn(
        'space-y-1 break-words [overflow-wrap:anywhere]',
        variant === 'title' ? 'text-sm font-semibold tracking-tight text-foreground' : null,
        variant === 'subtitle' ? 'text-xs font-medium text-foreground/90' : null,
        variant === 'muted' ? 'text-[11px] leading-relaxed text-muted-foreground' : null,
        variant === 'caption' ? 'text-[10px] text-muted-foreground' : null,
        variant === 'body' ? 'text-xs leading-relaxed text-foreground/90' : null,
      )}
    >
      {renderGenUiRichText(content)}
    </div>
  )
}

export function FlipCardComp({ props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const rawCards = Array.isArray(props.cards)
    ? (props.cards as Array<Record<string, unknown>>)
    : props.front !== undefined || props.back !== undefined
      ? [props]
      : []
  const [flipped, setFlipped] = useState<Set<number>>(() => new Set())
  if (rawCards.length === 0) return null
  const cols = num(props.columns, rawCards.length > 1 ? 2 : 1)
  const colClass =
    cols >= 3
      ? 'grid-cols-1 @md:grid-cols-3'
      : cols === 2
        ? 'grid-cols-1 @md:grid-cols-2'
        : 'grid-cols-1'
  const toggle = (idx: number) => {
    setFlipped((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }
  return (
    <div className={cn('grid min-w-0 gap-2', colClass)} data-testid="gen-ui-flipcard">
      {rawCards.map((card, idx) => {
        const obj = (card ?? {}) as Record<string, unknown>
        const front = rStr(obj.front, scope)
        const back = rStr(obj.back, scope)
        const tag = rStr(obj.tag, scope)
        const hint = rStr(obj.hint, scope)
        const isBack = flipped.has(idx)
        return (
          <button
            key={str(obj.id, String(idx))}
            type="button"
            aria-pressed={isBack}
            onClick={() => toggle(idx)}
            className={cn(
              'flex min-h-[88px] w-full cursor-pointer flex-col justify-between rounded-xl border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
              isBack
                ? 'border-primary/40 bg-primary/6 text-foreground'
                : 'border-border/60 bg-card/70 text-foreground hover:border-border hover:bg-card',
            )}
          >
            <div className="flex items-center justify-between gap-2">
              {tag ? (
                <span className="rounded-full border border-border/60 bg-background/80 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                  {renderInlineFormattedText(tag)}
                </span>
              ) : (
                <span className="text-[10px] font-medium text-muted-foreground">
                  {isBack ? '背面解析' : '正面'}
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                <RefreshCw className="size-2.5" />
                {isBack ? '点击翻回' : '点击翻转'}
              </span>
            </div>
            <div className="my-2 space-y-1 text-xs leading-relaxed">
              {renderGenUiRichText(isBack ? back : front)}
            </div>
            {hint && !isBack ? (
              <p className="text-[10px] text-muted-foreground">{renderInlineFormattedText(hint)}</p>
            ) : (
              <span className="text-[10px] text-muted-foreground/70">{isBack ? '已翻转' : ' '}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export function KeyValueComp({ props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const rawItems = Array.isArray(props.items) ? (props.items as Array<Record<string, unknown>>) : []
  if (rawItems.length === 0) return null
  const cols = num(props.columns, 2)
  const colClass =
    cols >= 3
      ? 'grid-cols-1 @md:grid-cols-3'
      : cols === 1
        ? 'grid-cols-1'
        : 'grid-cols-1 @md:grid-cols-2'
  return (
    <div className={cn('grid min-w-0 gap-2', colClass)} data-testid="gen-ui-keyvalue">
      {rawItems.map((item, idx) => {
        const obj = (item ?? {}) as Record<string, unknown>
        const label = rStr(obj.label ?? obj.key, scope)
        const val = rStr(obj.value, scope, '—')
        const hint = rStr(obj.hint, scope)
        const tone = rStr(obj.tone, scope)
        const borderCls =
          tone === 'primary'
            ? 'border-primary/30 bg-primary/5'
            : tone === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/5'
              : tone === 'warning'
                ? 'border-amber-500/30 bg-amber-500/5'
                : tone === 'danger'
                  ? 'border-destructive/30 bg-destructive/5'
                  : 'border-border/60 bg-card/60'
        return (
          <div key={`${label}-${idx}`} className={cn('min-w-0 rounded-lg border px-2.5 py-2', borderCls)}>
            <p className="truncate text-[10px] font-medium text-muted-foreground">{label}</p>
            <p className="mt-0.5 whitespace-pre-wrap break-words text-xs font-medium text-foreground [overflow-wrap:anywhere]">
              {renderInlineFormattedText(val)}
            </p>
            {hint ? <p className="mt-0.5 text-[10px] text-muted-foreground/85">{renderInlineFormattedText(hint)}</p> : null}
          </div>
        )
      })}
    </div>
  )
}

export function DiagramComp({ props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const rawCode = rStr(props.code ?? props.mermaid ?? props.source, scope)
  const cleanCode = rawCode
    .replace(/^```(?:mermaid)?[\r\n]*/i, '')
    .replace(/^mermaid[\r\n]+/i, '')
    .replace(/[\r\n]*```\s*$/i, '')
    .trim()
  const title = rStr(props.title, scope)
  const caption = rStr(props.caption, scope)
  const [copied, setCopied] = useState(false)
  if (!cleanCode) return null
  const copy = () => {
    void navigator.clipboard?.writeText(cleanCode).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }).catch(() => {})
  }
  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card/60" data-testid="gen-ui-diagram">
      <div className="flex items-center justify-between gap-2 border-b border-border/40 px-2.5 py-1.5 text-[11px]">
        <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground/90">
          <GitCommit className="size-3.5 shrink-0 text-primary" />
          <span className="truncate">{title || '图解视图'}</span>
        </span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground"
        >
          {copied ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
          <span>{copied ? '已复制' : '复制 Mermaid'}</span>
        </button>
      </div>
      <div className="min-w-0 p-2.5">
        {runtime.renderMermaid ? (
          runtime.renderMermaid(cleanCode)
        ) : (
          <pre className="max-h-60 overflow-auto rounded bg-muted/40 p-2 font-mono text-[10px] leading-relaxed text-foreground">
            {cleanCode}
          </pre>
        )}
        {caption ? <p className="mt-1.5 text-[10px] text-muted-foreground">{caption}</p> : null}
      </div>
    </div>
  )
}

export function BadgeComp({ props, runtime }: GenUiComponentProps) {
  const label = rStr(props.label ?? props.text, runtime.resolvedState)
  const tone = rStr(props.tone, runtime.resolvedState, 'neutral')
  const toneClass =
    tone === 'primary'
      ? 'border-primary/30 bg-primary/10 text-primary'
      : tone === 'success'
        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
        : tone === 'warning'
          ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400'
          : tone === 'danger'
            ? 'border-destructive/30 bg-destructive/10 text-destructive'
            : 'border-border/60 bg-muted/50 text-muted-foreground'
  return (
    <span className={cn('inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium', toneClass)}>
      {label}
    </span>
  )
}

export function CalloutComp({ props, children, runtime }: GenUiComponentProps) {
  const title = rStr(props.title, runtime.resolvedState)
  const content = rStr(props.content ?? props.text, runtime.resolvedState)
  const tone = rStr(props.tone, runtime.resolvedState, 'info')
  const cfg =
    tone === 'success'
      ? { cls: 'border-emerald-500/30 bg-emerald-500/8 text-emerald-800 dark:text-emerald-300', Icon: CheckCircle2 }
      : tone === 'warning'
        ? { cls: 'border-amber-500/30 bg-amber-500/8 text-amber-800 dark:text-amber-300', Icon: AlertTriangle }
        : tone === 'danger'
          ? { cls: 'border-destructive/30 bg-destructive/8 text-destructive', Icon: AlertCircle }
          : { cls: 'border-primary/25 bg-primary/6 text-foreground', Icon: Info }
  const Icon = cfg.Icon
  return (
    <div className={cn('flex items-start gap-2 rounded-lg border px-3 py-2 text-xs', cfg.cls)}>
      <Icon className="mt-0.5 size-3.5 shrink-0" />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title ? <p className="font-semibold">{renderInlineFormattedText(title)}</p> : null}
        {content ? <div className="space-y-1 text-[11px] leading-relaxed opacity-90">{renderGenUiRichText(content)}</div> : null}
        {children}
      </div>
    </div>
  )
}

function ProgressTrack({ pct, compact = false }: { pct: number, compact?: boolean }) {
  return (
    <div aria-hidden className={cn('w-full overflow-hidden rounded-full bg-muted/70', compact ? 'h-1' : 'h-2')}>
      <div className={cn('h-full rounded-full bg-primary', !compact && 'motion-safe:transition-[width] motion-safe:duration-300')}
        style={{ width: pct + '%' }} />
    </div>
  )
}

export function ProgressComp({ props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const label = rStr(props.label, scope)
  const valueFrom = typeof props.valueFrom === 'string' ? props.valueFrom.trim() : ''
  const rawValue = valueFrom && valueFrom in scope ? scope[valueFrom] : props.value
  const value = rNum(rawValue, scope, 0)
  const max = Math.max(1, rNum(props.max, scope, 100))
  const pct = Math.min(100, Math.max(0, (value / max) * 100))
  return (
    <div className="min-w-0 space-y-1">
      {label || props.showValue !== false ? (
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="truncate font-medium text-foreground/90">{label}</span>
          {props.showValue !== false ? (
            <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{Math.round(pct)}%</span>
          ) : null}
        </div>
      ) : null}
      <div role="progressbar" aria-label={label || '进度'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <ProgressTrack pct={pct} />
      </div>
    </div>
  )
}

export function MetricComp({ id, props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const label = rStr(props.label, scope)
  const metric = resolveGenUiMetric(runtime.result.spec, id, scope, props)
  const unit = props.aggregate && typeof metric.value === 'number' ? rStr(props.unit, scope) : ''
  const value = str(metric.value, metric.diagnostics.length ? '—' : '') + unit
  const delta = rStr(props.delta ?? props.change, scope)
  const hint = rStr(props.hint, scope)
  const trend = rStr(props.trend, scope, 'neutral')
  const trendCls =
    trend === 'up'
      ? 'text-emerald-600 dark:text-emerald-400'
      : trend === 'down'
        ? 'text-destructive'
        : 'text-muted-foreground'
  const raw = resolveGenUiValue(props.sparkline, scope)
  const series = Array.isArray(raw) ? raw.slice(-64).map(v => typeof v === 'number' && Number.isFinite(v) ? v : null) : []
  const featured = props.featured === true
  const hasTrend = series.filter(v => v !== null).length >= 2
  const text = (
    <>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className={cn('mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 tabular-nums', !hasTrend && 'justify-between')}>
        <span className={cn('min-w-0 leading-tight font-semibold tracking-tight text-foreground',
          featured ? 'text-3xl @xs:text-4xl' : 'text-lg @lg:text-xl')}>{value}</span>
        {delta ? (
          <span className={cn('inline-flex min-w-0 items-center gap-0.5 text-[11px] font-medium', trendCls)}>
            {trend === 'up' ? <ArrowUpRight className="size-3" /> : trend === 'down' ? <ArrowDownRight className="size-3" /> : <Minus className="size-3" />}
            {delta}
          </span>
        ) : null}
      </div>
      {!runtime.streaming && metric.diagnostics.length > 0 && (
        <p role="status" className="mt-1 text-xs text-destructive">{metric.diagnostics[0].message}</p>
      )}
      {hint ? <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{hint}</p> : null}
    </>
  )
  if (featured) {
    return (
      <div className="@container flex min-w-0 flex-col justify-between gap-5 rounded-xl border border-border/70 bg-card p-5 wrap-anywhere"
        data-testid="gen-ui-metric">
        <div>{text}</div>
        {hasTrend && <MetricTrend label={label} series={series} featured />}
      </div>
    )
  }
  return (
    <div className="min-w-0 rounded-xl border border-border/70 bg-card p-3 wrap-anywhere @lg:p-4" data-testid="gen-ui-metric">
      {hasTrend ? (
        <div className="@container">
          <div className="grid grid-cols-1 items-center gap-2 @min-[14rem]:grid-cols-[minmax(0,1fr)_35%]">
            <div className="min-w-0">{text}</div>
            <MetricTrend label={label} series={series} />
          </div>
        </div>
      ) : text}
    </div>
  )
}

export function TableComp({ id, props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const captionId = useId()
  const tableId = useId()
  const caption = rStr(props.caption, scope)
  const search = rStr(props.search, scope).trim()
  const rows = useMemo(() => resolveRows(props.rows, scope), [props.rows, scope])
  const partial = runtime.result.spec.truncations &&
    getGenUiRowTruncation(runtime.result.spec, id, 'rows', resolveGenUiValue(props.rows, scope))
  const columns = useMemo(() => tableColumns(props.columns, rows), [props.columns, rows])
  const sortable = props.sortable !== false
  const size = rNum(props.pageSize, scope, 0)
  const pageSize = Number.isSafeInteger(size) && size > 0 ? size : 0
  const [view, setView] = useTableView(id)
  const sort = view?.sort
  const active = sortable && sort && columns.some(c => c.key === sort.key) ? sort : null
  const criteria = useMemo(() => tableFilter(props.filter, columns, scope), [props.filter, columns, scope])
  const query = JSON.stringify([search, criteria])
  const showCount = props.search !== undefined || props.filter !== undefined
  const shown = useMemo(() => visibleRows(rows, columns, search, active, criteria), [rows, columns, search, active, criteria])
  const pageCount = pageSize ? Math.ceil(shown.length / pageSize) : 1
  const page = view && view.query === query && view.pageSize === pageSize && view.sort === active
    ? Math.min(view.page, Math.max(0, pageCount - 1))
    : 0
  const start = page * pageSize
  const visible = pageSize ? shown.slice(start, start + pageSize) : shown

  // Persist a clamped page or invalidated sort so it cannot reappear on later patches.
  useEffect(() => {
    if (view && (view.page !== page || view.sort !== active || view.query !== query || view.pageSize !== pageSize)) {
      setView({ page, sort: active, query, pageSize })
    }
  }, [view, page, active, query, pageSize, setView])

  if (!columns.length && !caption && props.search === undefined) return null

  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-border/70 bg-card text-xs" data-testid="gen-ui-table">
      {partial && (
        <p className="px-3 py-2 text-muted-foreground">
          已载入 {rows.length} 条，原始输入 {partial.originalCount} 条。排序和筛选仅覆盖已载入的数据。
        </p>
      )}
      {(caption || showCount) && (
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border/60 px-3 py-2.5">
          {caption && <span id={captionId} className="font-semibold text-foreground wrap-anywhere">{caption}</span>}
          {showCount && (
            <span role="status" className="ml-auto text-muted-foreground tabular-nums">{shown.length} / {rows.length} 条</span>
          )}
        </div>
      )}
      <div className="overflow-x-auto overscroll-x-contain focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
        <table id={tableId} aria-labelledby={caption ? captionId : undefined} className="w-full border-separate border-spacing-0 text-left">
          <thead>
            <tr>
              {columns.map(col => {
                const dir = active?.key === col.key ? active.dir : null
                const Icon = dir === 'asc' ? ArrowUp : dir === 'desc' ? ArrowDown : ArrowUpDown
                return (
                  <th key={col.key} scope="col" aria-sort={dir ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={cn('border-b border-border/60 bg-muted px-2 font-medium first:sticky first:left-0 @xs:px-2.5 @lg:px-3',
                      col.right && 'text-right', dir ? 'text-primary' : 'text-muted-foreground', !sortable && 'py-2.5')}>
                    {sortable ? (
                      <button type="button"
                        onClick={() => setView({
                          sort: { key: col.key, dir: dir === 'asc' ? 'desc' : 'asc' }, page: 0, query, pageSize,
                        })}
                        className="inline-flex min-h-9 max-w-full cursor-pointer items-center gap-1 rounded-sm align-middle hover:text-primary focus-visible:outline-2 focus-visible:outline-ring">
                        <span className="max-w-40 wrap-anywhere">{col.label}</span>
                        <Icon aria-hidden className={cn('size-3 shrink-0', !dir && 'opacity-65')} />
                      </button>
                    ) : <span className="block max-w-40 wrap-anywhere">{col.label}</span>}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map(({ row, index }) => (
              <tr key={index} className="group/row">
                {columns.map(col => {
                  const text = cellText(row, col)
                  const pct = col.progress ? progressValue(text) : null
                  return (
                    <td key={col.key}
                      className={cn('border-b border-border/50 bg-card px-2 py-2.5 leading-relaxed text-foreground group-last/row:border-b-0 group-hover/row:bg-muted first:sticky first:left-0 @xs:px-2.5 @lg:px-3',
                        col.right && 'text-right tabular-nums')}>
                      <div className={cn('min-w-10 wrap-anywhere @xs:min-w-12', col.right ? 'ml-auto max-w-32' : 'max-w-72')}>
                        {renderInlineFormattedText(text || '—')}
                        {pct !== null && (
                          <div data-progress={pct} className={cn('mt-0.5 max-w-20', col.right && 'ml-auto')}>
                            <ProgressTrack pct={pct} compact />
                          </div>
                        )}
                      </div>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pageCount > 1 && (
        <nav aria-label={caption ? caption + '分页' : '表格分页'}
          className="flex flex-wrap items-center justify-between gap-1 border-t border-border/60 px-2 py-1.5 @xs:px-3">
          <Button type="button" variant="ghost" size="sm" focusableWhenDisabled
            className="px-2 text-xs aria-disabled:cursor-default aria-disabled:opacity-50 aria-disabled:hover:bg-transparent"
            aria-controls={tableId} disabled={page === 0}
            onClick={() => setView({ page: page - 1, sort: active, query, pageSize })}>
            上一页
          </Button>
          <span role="status" aria-atomic="true" className="text-muted-foreground tabular-nums">
            <span className="sr-only">第 {page + 1} 页，共 {pageCount} 页</span>
            <span aria-hidden>{page + 1} / {pageCount}</span>
            <span className="hidden @sm:inline"> · 第 {start + 1}–{start + visible.length} 条</span>
          </span>
          <Button type="button" variant="ghost" size="sm" focusableWhenDisabled
            className="px-2 text-xs aria-disabled:cursor-default aria-disabled:opacity-50 aria-disabled:hover:bg-transparent"
            aria-controls={tableId} disabled={page + 1 >= pageCount}
            onClick={() => setView({ page: page + 1, sort: active, query, pageSize })}>
            下一页
          </Button>
        </nav>
      )}
      {!shown.length && (
        <p className="px-3 py-6 text-center text-muted-foreground">{(search || criteria.length) && rows.length
          ? partial ? '已载入的数据中没有匹配的记录' : '没有匹配的记录'
          : '暂无数据'}</p>
      )}
    </div>
  )
}

export function ChartComp({ id, props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const data = useMemo(() => resolveRows(props.data, scope), [props.data, scope])
  const partial = runtime.result.spec.truncations &&
    getGenUiRowTruncation(runtime.result.spec, id, 'data', resolveGenUiValue(props.data, scope))
  const series = Array.isArray(props.series) ? (props.series as GenUiChartSeries[]) : undefined
  const selectionKey = chartSelectionKey(props.selectionKey)
  const selected = selectionKey ? scope[selectionKey] : null
  const thresholdKey = typeof props.thresholdKey === 'string' ? props.thresholdKey.trim() : ''
  const rawThreshold = thresholdKey && thresholdKey in scope ? scope[thresholdKey] : resolveGenUiValue(props.threshold, scope)
  const thresholdNum = num(rawThreshold, Number.NaN)
  const threshold = Number.isFinite(thresholdNum) ? thresholdNum : undefined
  const thresholdLabel = rStr(props.thresholdLabel, scope) || undefined
  const valueNum = num(resolveGenUiValue(props.value, scope), Number.NaN)
  const minNum = num(resolveGenUiValue(props.min, scope), Number.NaN)
  const maxNum = num(resolveGenUiValue(props.max, scope), Number.NaN)

  return (
    <GenUiChart
      originalCount={partial?.originalCount}
      selectedValue={!selectionKey ? undefined : typeof selected === 'string' || typeof selected === 'number'
        || typeof selected === 'boolean' ? selected : null}
      onSelectionChange={selectionKey ? value => runtime.setField(selectionKey, value) : undefined}
      chartType={rStr(props.chartType ?? props.kind, scope, 'bar')}
      title={rStr(props.title, scope) || undefined}
      data={data}
      xKey={str(props.xKey) || undefined}
      yKey={str(props.yKey) || undefined}
      sizeKey={str(props.sizeKey) || undefined}
      series={series}
      value={Number.isFinite(valueNum) ? valueNum : undefined}
      min={Number.isFinite(minNum) ? minNum : undefined}
      max={Number.isFinite(maxNum) ? maxNum : undefined}
      unit={rStr(props.unit, scope) || undefined}
      threshold={threshold}
      thresholdLabel={thresholdLabel}
      height={typeof props.height === 'number' ? props.height : undefined}
      compactHeight={typeof props.compactHeight === 'number' ? props.compactHeight : undefined}
    />
  )
}

export function TimelineComp({ props }: GenUiComponentProps) {
  const items = Array.isArray(props.items) ? (props.items as Array<Record<string, unknown>>) : []
  if (items.length === 0) return null
  return (
    <ol className="relative space-y-2.5 border-l border-border/60 pl-4" data-testid="gen-ui-timeline">
      {items.map((item, idx) => {
        const status = str(item.status, 'pending')
        const dotCls =
          status === 'done'
            ? 'border-emerald-500 bg-emerald-500'
            : status === 'active'
              ? 'border-primary bg-primary ring-2 ring-primary/25'
              : 'border-border bg-background'
        return (
          <li key={idx} className="relative space-y-0.5">
            <span className={cn('absolute -left-[21px] top-1 size-2.5 rounded-full border-2', dotCls)} />
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-foreground">{renderInlineFormattedText(str(item.title))}</span>
              {item.time ? <span className="font-mono text-[10px] text-muted-foreground">{str(item.time)}</span> : null}
            </div>
            {item.subtitle ? <p className="text-[11px] font-medium text-muted-foreground">{renderInlineFormattedText(str(item.subtitle))}</p> : null}
            {item.description ? <div className="space-y-1 text-[11px] leading-relaxed text-muted-foreground/90">{renderGenUiRichText(str(item.description))}</div> : null}
          </li>
        )
      })}
    </ol>
  )
}

export function CodeBlockComp({ props }: GenUiComponentProps) {
  const code = str(props.code)
  const language = str(props.language)
  const title = str(props.title)
  const [copied, setCopied] = useState(false)
  const copy = () => {
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }).catch(() => {})
  }
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-border/60 bg-muted/30">
      <div className="flex items-center justify-between border-b border-border/40 px-2.5 py-1 text-[10px] text-muted-foreground">
        <span className="truncate font-mono">{title || language || 'code'}</span>
        <button type="button" onClick={copy} className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer">
          {copied ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
          <span>{copied ? '已复制' : '复制'}</span>
        </button>
      </div>
      <pre className="max-h-64 overflow-auto p-2.5 font-mono text-[11px] leading-relaxed text-foreground/90">{code}</pre>
    </div>
  )
}
