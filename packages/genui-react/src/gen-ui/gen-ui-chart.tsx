import { measurement } from './numeric-text.js'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { axisLabels, chartScale, lineRuns, tickLabel } from './chart-layout.js'
import { Button } from '../primitives/button.js'
import { useChartCursor, type ChartSelection } from './chart-navigation.js'
import { isShortcut } from './group-navigation.js'
import { cn } from '../primitives/cn.js'
import { GenUiExtraChart } from './gen-ui-chart-extra.js'

export interface GenUiChartSeries {
  key: string
  label?: string
  color?: string
}

export type ChartValue = string | number | boolean | null

export interface GenUiChartProps {
  originalCount?: number
  selectedValue?: ChartValue
  onSelectionChange?: (value: ChartValue) => void
  chartType?: string
  title?: string
  data: Array<Record<string, unknown>>
  xKey?: string
  yKey?: string
  sizeKey?: string
  series?: GenUiChartSeries[]
  value?: number
  min?: number
  max?: number
  unit?: string
  threshold?: number
  thresholdLabel?: string
  height?: number
  compactHeight?: number
  className?: string
}

const DEFAULT_PALETTE = [
  'var(--chart-1, #2563eb)',
  'var(--chart-2, #10b981)',
  'var(--chart-3, #f59e0b)',
  'var(--chart-4, #8b5cf6)',
  'var(--chart-5, #ef4444)',
]

function formatNum(value: number): string {
  if (!Number.isFinite(value)) return '0'
  const abs = Math.abs(value)
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (abs >= 10_000) return `${(value / 1_000).toFixed(1)}k`
  if (Number.isInteger(value)) return String(value)
  return value.toFixed(2).replace(/\.?0+$/, '')
}

function asNumber(value: unknown): number {
  return measurement(value) ?? 0
}

function inferKeys(data: Array<Record<string, unknown>>, xKey?: string, series?: GenUiChartSeries[]) {
  const first = data[0] ?? {}
  const keys = Array.from(new Set(data.flatMap(row => Object.keys(row))))
  const resolvedX =
    xKey && keys.includes(xKey)
      ? xKey
      : keys.find((k) => typeof first[k] === 'string') ?? keys[0] ?? 'label'
  const resolvedSeries: GenUiChartSeries[] =
    series && series.length > 0
      ? series
      : keys
          .filter((k) => k !== resolvedX && data.some(row => measurement(row[k]) !== null))
          .slice(0, 5)
          .map((k) => ({ key: k, label: k }))
  return { xKey: resolvedX, series: resolvedSeries }
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
}

function describeArc(cx: number, cy: number, rOuter: number, rInner: number, startAngle: number, endAngle: number) {
  const clampedEnd = endAngle - startAngle >= 359.99 ? startAngle + 359.99 : endAngle
  const outerStart = polarToCartesian(cx, cy, rOuter, clampedEnd)
  const outerEnd = polarToCartesian(cx, cy, rOuter, startAngle)
  const largeArc = clampedEnd - startAngle > 180 ? 1 : 0
  if (rInner <= 0) {
    return `M ${cx} ${cy} L ${outerEnd.x} ${outerEnd.y} A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${outerStart.x} ${outerStart.y} Z`
  }
  const innerStart = polarToCartesian(cx, cy, rInner, clampedEnd)
  const innerEnd = polarToCartesian(cx, cy, rInner, startAngle)
  return [
    `M ${outerEnd.x} ${outerEnd.y}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${outerStart.x} ${outerStart.y}`,
    `L ${innerStart.x} ${innerStart.y}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${innerEnd.x} ${innerEnd.y}`,
    'Z',
  ].join(' ')
}

const EXTRA_CHART_KINDS = new Set([
  'stackedbar',
  'horizontalbar',
  'radar',
  'scatter',
  'heatmap',
  'funnel',
  'gauge',
  'waterfall',
  'treemap',
])

const rowLimits = new Map([
  ['horizontalbar', 16], ['radar', 12], ['heatmap', 12], ['funnel', 10], ['waterfall', 14], ['treemap', 20],
])

/**
 * 零外部重依赖、原生主题变量驱动的交互式 SVG 图表（支持 14 种主流图表）。
 * 同步渲染、无 ResizeObserver 零高陷阱，适配全部浅色/深色主题。
 */
export function GenUiChart(props: GenUiChartProps) {
  const kind = (props.chartType || 'bar').toLowerCase().replace(/[\s_-]/g, '')
  const limit = rowLimits.get(kind) ?? 40
  const rows = useMemo(() => Array.isArray(props.data)
    ? props.data.filter(row => row && typeof row === 'object' && !Array.isArray(row))
    : [], [props.data])
  const data = useMemo(() => rows.slice(0, limit), [rows, limit])
  const chart = <ChartView {...props} kind={kind} data={data} />
  if (rows.length <= limit || kind === 'gauge') return chart
  return (
    <div className="min-w-0 space-y-1.5">
      {chart}
      <p className="text-xs text-muted-foreground">
        仅显示前 {limit} 条，{props.originalCount && props.originalCount > rows.length
          ? `原始输入 ${props.originalCount} 条` : `共 ${rows.length} 条`}。图中统计仅包含显示的数据。
      </p>
    </div>
  )
}

function ChartView({
  kind,
  title,
  data: safeData,
  selectedValue,
  onSelectionChange,
  xKey: xKeyProp,
  yKey,
  sizeKey,
  series: seriesProp,
  value,
  min,
  max,
  unit,
  threshold,
  thresholdLabel,
  height: heightProp,
  compactHeight,
  className,
}: GenUiChartProps & { kind: string }) {
  const { xKey, series } = useMemo(() => {
    const declared = Array.isArray(seriesProp)
      ? seriesProp.filter(s => s && typeof s.key === 'string').map(s => ({
          key: s.key,
          label: typeof s.label === 'string' ? s.label : undefined,
          color: typeof s.color === 'string' ? s.color : undefined,
        }))
      : undefined
    const explicit = !declared?.length && yKey && kind !== 'scatter' ? [{ key: yKey }] : declared
    return inferKeys(safeData, xKeyProp, explicit)
  }, [safeData, xKeyProp, yKey, seriesProp, kind])

  const height = Math.min(360, Math.max(150, typeof heightProp === 'number' && Number.isFinite(heightProp) ? heightProp : 210))

  let data = safeData
  let scatterX: string | undefined
  if (kind === 'scatter') {
    const keys = Array.from(new Set(data.flatMap(row => Object.keys(row))))
      .filter(k => k !== sizeKey && data.some(row => measurement(row[k]) !== null))
    scatterX = keys.includes(xKey) ? xKey : keys.find(k => k !== yKey)
    const y = yKey || series.find(s => s.key !== scatterX && s.key !== sizeKey)?.key || keys.find(k => k !== scatterX)
    const x = scatterX
    data = x && y ? safeData.filter(row => measurement(row[x]) !== null && measurement(row[y]) !== null) : []
    yKey = y
  }
  const index = selectedValue == null ? -1 : data.findIndex(row => row[xKey] === selectedValue)
  const selection: ChartSelection = {
    selectedIndex: selectedValue === undefined ? undefined : index < 0 ? null : index,
    onSelectIndex: onSelectionChange && (i => {
      const v = i === null ? null : data[i]?.[xKey]
      if (v === null || typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) {
        onSelectionChange(v)
      }
    }),
  }

  const hasGaugeDirectValue = kind === 'gauge' && typeof value === 'number' && Number.isFinite(value)
  const canRenderExtra = EXTRA_CHART_KINDS.has(kind) && (hasGaugeDirectValue || (data.length > 0 && (series.length > 0 || kind === 'scatter')))

  if (canRenderExtra) {
    return (
      <GenUiExtraChart
        key={kind}
        scatterX={scatterX}
        kind={kind}
        title={title}
        data={data} {...selection}
        xKey={xKey}
        yKey={yKey}
        sizeKey={sizeKey}
        series={series}
        value={value}
        min={min}
        max={max}
        unit={unit}
        threshold={threshold}
        thresholdLabel={thresholdLabel}
        height={height}
        palette={DEFAULT_PALETTE}
        formatNum={formatNum}
        asNumber={asNumber}
        className={className}
      />
    )
  }

  if (data.length === 0 || series.length === 0) {
    return (
      <div className={cn('rounded-lg border border-border/50 bg-muted/20 px-3 py-4 text-center text-[11px] text-muted-foreground', className)}>
        {title ? <p className="mb-1 font-medium text-foreground">{title}</p> : null}
        暂无可绘制的数据点
      </div>
    )
  }

  // ── Pie / Donut ──
  if (kind === 'pie' || kind === 'donut') {
    return <RadialChart kind={kind} title={title} data={data} {...selection} xKey={xKey} yKey={series[0]!.key}
      unit={unit} className={className} />
  }

  return (
    <CartesianChart kind={kind} title={title} data={data} {...selection} xKey={xKey} series={series} height={height} compactHeight={compactHeight}
      unit={unit} threshold={Number.isFinite(threshold) ? threshold : undefined}
      thresholdLabel={thresholdLabel} className={className} />
  )
}

type RadialProps = ChartSelection & Pick<GenUiChartProps, 'title' | 'data' | 'className' | 'unit'> & {
  kind: 'pie' | 'donut'
  xKey: string
  yKey: string
}

function RadialChart({ kind, title, data, xKey, yKey, unit, className, selectedIndex, onSelectIndex }: RadialProps) {
  const legend = useRef<HTMLDivElement>(null)
  const [pinned, setPinned] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const occurrences = new Map<string, number>()
  const slices = data.map((row, i) => {
    const label = String(row[xKey] ?? '#' + (i + 1))
    const occurrence = occurrences.get(label) ?? 0
    occurrences.set(label, occurrence + 1)
    return {
      id: occurrence + ':' + label, label, value: Math.max(0, asNumber(row[yKey])),
      color: (typeof row.color === 'string' && row.color) || DEFAULT_PALETTE[i % DEFAULT_PALETTE.length]!,
    }
  })
  // Normalize before summing so two finite measurements cannot overflow the sector geometry.
  const scale = Math.max(...slices.map(s => s.value)) || 1
  const sum = slices.reduce((acc, s) => acc + s.value / scale, 0)
  const total = slices.reduce((acc, s) => acc + s.value, 0)
  let cursor = 0
  const arcs = slices.map(slice => {
    const start = cursor
    const share = sum ? slice.value / scale / sum : 0
    cursor += 360 * share
    return { ...slice, start, end: cursor, pct: (share * 100).toFixed(1) + '%' }
  })
  const selected = selectedIndex === undefined ? arcs.findIndex(s => s.id === pinned) : selectedIndex ?? -1
  const active = arcs.find(s => s.id === hover) ?? arcs[selected]
  useEffect(() => {
    if (selected < 0) setPinned(null)
  }, [selected])
  const select = (index: number) => {
    setHover(null)
    setPinned(arcs[index]?.id ?? null)
    onSelectIndex?.(index < 0 ? null : index)
  }
  const toggle = (id: string) => select(arcs[selected]?.id === id ? -1 : arcs.findIndex(s => s.id === id))
  const name = title || (kind === 'pie' ? '饼图' : '环形图')

  return (
    <div className={cn('rounded-xl border border-border/70 bg-card p-3 @lg:p-4', className)}
      data-testid="gen-ui-chart" data-chart-type={kind}>
      {title && <p className="mb-2 text-sm font-semibold wrap-anywhere">{title}</p>}
      <div className="flex flex-wrap items-center gap-4" onPointerLeave={() => setHover(null)}>
        <svg viewBox="0 0 180 180" className="mx-auto w-40 max-w-full shrink-0 select-none" role="img" aria-label={name}>
          {arcs.filter(arc => arc.value > 0).map(arc => (
            <path key={arc.id} d={describeArc(90, 90, active === arc ? 78 : 74, kind === 'donut' ? 42 : 0, arc.start, arc.end)}
              fill={arc.color} className="cursor-pointer motion-safe:transition-opacity"
              opacity={!active || active === arc ? 0.92 : 0.45}
              onPointerEnter={e => { if (e.pointerType === 'mouse') setHover(arc.id) }}
              onPointerLeave={() => setHover(null)} onClick={() => {
                toggle(arc.id)
                legend.current?.querySelectorAll('button')[arcs.indexOf(arc)]?.focus({ preventScroll: true })
              }} />
          ))}
          {kind === 'donut' && (
            <g textAnchor="middle" pointerEvents="none">
              <text x="90" y="86" className="fill-foreground text-[13px] font-semibold">
                {active?.pct ?? (Number.isFinite(total) ? tickLabel(Number(total.toPrecision(12))) : '—')}
              </text>
              <text x="90" y="102" className="fill-muted-foreground text-[10px]">
                {active ? Array.from(active.label).slice(0, 6).join('') : '总计'}
              </text>
            </g>
          )}
        </svg>
        <div ref={legend} role="group" aria-label={name + '图例'} className="min-w-0 flex-[1_1_160px] space-y-1">
          {arcs.map((arc, index) => (
            <Button key={arc.id} type="button" variant="ghost" size="sm"
              tabIndex={index === Math.max(0, selected) ? 0 : -1} aria-pressed={selected === index}
              onPointerEnter={e => { if (e.pointerType === 'mouse') setHover(arc.id) }}
              onPointerLeave={() => setHover(null)} onClick={() => toggle(arc.id)}
              onKeyDown={event => {
                if (isShortcut(event)) return
                let next: number
                switch (event.key) {
                  case 'Home': next = 0; break
                  case 'End': next = arcs.length - 1; break
                  case 'ArrowUp': case 'ArrowLeft': next = (index + arcs.length - 1) % arcs.length; break
                  case 'ArrowDown': case 'ArrowRight': next = (index + 1) % arcs.length; break
                  case 'Escape':
                    if (selected < 0) return
                    event.stopPropagation()
                    next = -1
                    break
                  default: return
                }
                event.preventDefault()
                select(next)
                legend.current?.querySelectorAll('button')[Math.max(0, next)]?.focus()
              }}
              className={cn('h-auto min-h-9 w-full flex-wrap justify-between gap-x-2 gap-y-0.5 px-2 py-1.5 text-xs whitespace-normal',
                active === arc && 'bg-muted')}>
              <span className="flex min-w-0 items-center gap-1.5 text-left wrap-anywhere">
                <span className="size-2.5 shrink-0 rounded-xs" style={{ backgroundColor: arc.color }} />
                {arc.label}
              </span>
              <span className="ml-auto text-muted-foreground tabular-nums wrap-anywhere">
                {arc.value}{unit ? ' ' + unit : ''} · {arc.pct}
              </span>
            </Button>
          ))}
        </div>
      </div>
    </div>
  )
}

type CartesianProps = ChartSelection & GenUiChartProps & { kind: string, series: GenUiChartSeries[], xKey: string, height: number }

function CartesianChart({ kind, title, data, xKey, series, unit, threshold, thresholdLabel, height: defaultHeight, compactHeight, className, selectedIndex, onSelectIndex }: CartesianProps) {
  const id = useId()
  const container = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(360)
  const height = width < 480 && typeof compactHeight === 'number' && Number.isFinite(compactHeight)
    ? Math.max(150, Math.min(360, compactHeight)) : defaultHeight
  const { row: active, control, point, setHover, select, selected } = useChartCursor<SVGSVGElement>(
    data.length, { selectedIndex, onSelectIndex }, 1, data.length - 1,
  )
  useEffect(() => {
    if (!container.current || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      const w = Math.round(entry?.contentRect.width ?? 0)
      if (w > 0) setWidth(Math.max(160, w))
    })
    observer.observe(container.current)
    return () => observer.disconnect()
  }, [])

  const last = data.length - 1
  const bars = kind === 'bar'
  const labels = data.map((row, i) => String(row[xKey] ?? '#' + (i + 1)))
  const columns = series.map((s, i) => ({
    name: s.label || s.key,
    color: s.color || DEFAULT_PALETTE[i % DEFAULT_PALETTE.length]!,
    values: data.map(row => measurement(row[s.key])),
  }))
  const readings = columns.map(({ name, color, values }) => {
    const value = values[active]
    return { name, color, text: value == null ? '暂无数据' : String(value) + (unit ? ' ' + unit : '') }
  })
  const scale = chartScale([...columns.flatMap(s => s.values), threshold ?? null])
  const top = 12
  const bottom = height - 27
  const left = Math.max(26, ...scale.ticks.map(n => tickLabel(n).length * 7 + 10))
  const right = width - 8
  const step = (right - left) / (bars || !last ? data.length : last)
  const x = (i: number) => left + step * (bars || !last ? i + 0.5 : i)
  const y = (v: number) => bottom - scale.fraction(v) * (bottom - top)
  const zero = y(0)
  const groupWidth = Math.min(step * 0.8, 42 * columns.length)
  const slot = groupWidth / columns.length
  const barWidth = slot - Math.min(2, slot * 0.12)
  const goalColor = 'var(--destructive, #dc5353)'
  const goal = thresholdLabel ?? '阈值 ' + threshold + (unit ? ' ' + unit : '')

  return (
    <div ref={container} className={cn('min-w-0 rounded-xl border border-border/70 bg-card p-3 @lg:p-4', className)}
      data-testid="gen-ui-chart" data-chart-type={kind}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 wrap-anywhere">
        {title && <p className="text-sm font-semibold text-foreground">{title}</p>}
        {threshold !== undefined && (
          <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span className="w-4 shrink-0 border-t-2 border-dashed" style={{ borderColor: goalColor }} />
            {goal}
          </span>
        )}
      </div>
      <svg viewBox={'0 0 ' + width + ' ' + height} height={height}
        className="my-2 block w-full cursor-crosshair touch-pan-y rounded-md text-foreground select-none focus-visible:outline-2 focus-visible:outline-ring"
        {...control} aria-label={title || '图表读数'}
        aria-valuetext={[labels[active], ...readings.map(r => r.name + ' ' + r.text)].join('，')}
        onPointerLeave={() => setHover(null)}>
        {scale.ticks.map((t, i) => (
          <g key={i}>
            <line x1={left} y1={y(t)} x2={right} y2={y(t)} stroke="currentColor" data-zero={t === 0 || undefined}
              strokeOpacity={t === 0 ? 0.24 : 0.13} strokeDasharray={t === 0 ? undefined : '3 4'} />
            <text x={left - 7} y={y(t) + 4} textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">
              {tickLabel(t)}
            </text>
          </g>
        ))}
        {!bars && <line x1={x(active)} x2={x(active)} y1={top} y2={bottom} stroke="currentColor" strokeOpacity={0.25} strokeDasharray="3 3" />}
        {columns.map(({ color, values }, si) => {
          if (bars) return values.map((v, i) => v === null ? null : (
            <rect key={i} x={x(i) - groupWidth / 2 + slot * si + (slot - barWidth) / 2}
              y={Math.min(y(v), zero)} width={barWidth} height={Math.abs(y(v) - zero)}
              rx={Math.min(3, barWidth / 3)} fill={color} fillOpacity={active === i ? 1 : 0.73}
              className="motion-safe:transition-[fill-opacity] motion-safe:duration-150" />
          ))
          const gradient = id + '-area-' + si
          return (
            <g key={si}>
              {kind === 'area' && (
                <defs>
                  <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                    <stop stopColor={color} stopOpacity={0.24} />
                    <stop offset="1" stopColor={color} stopOpacity={0.025} />
                  </linearGradient>
                </defs>
              )}
              {lineRuns(values).map(run => {
                const start = run[0]!.index
                const end = run[run.length - 1]!.index
                const path = 'M ' + run.map(pt => x(pt.index) + ',' + y(pt.value)).join(' L ')
                return (
                  <g key={start}>
                    {kind === 'area' && start !== end && (
                      <path d={path + ' L ' + x(end) + ',' + zero + ' L ' + x(start) + ',' + zero + ' Z'} fill={'url(#' + gradient + ')'} />
                    )}
                    <path d={path} fill="none" stroke={color} strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />
                    {run.map(({ index, value }) => (data.length <= 16 || index === active || start === end) && (
                      <circle key={index} cx={x(index)} cy={y(value)} r={index === active ? 4.5 : 2.5} fill={color}
                        className="stroke-card" strokeWidth={index === active ? 2 : 1} />
                    ))}
                  </g>
                )
              })}
            </g>
          )
        })}
        {threshold !== undefined && (
          <g data-testid="gen-ui-chart-threshold">
            <title>{goal}</title>
            <line x1={left} x2={right} y1={y(threshold)} y2={y(threshold)} stroke={goalColor}
              strokeWidth={1.5} strokeDasharray="5 4" strokeOpacity={0.9} />
          </g>
        )}
        {axisLabels(labels, x, left, right).map(label => (
          <text key={label.index} x={label.x} y={height - 7} textAnchor="middle" className="fill-muted-foreground text-[11px]">
            {label.text}
          </text>
        ))}
        {data.map((_, i) => {
          const start = i === 0 ? left - 5 : x(i) - step / 2
          const end = i === last ? right + 5 : x(i) + step / 2
          const hit = point(i)
          // Linked charts commit only completed clicks so scrolling cannot change the table.
          return <rect key={i} x={start} y={0} width={end - start} height={height} fill="transparent"
            {...hit} onClick={onSelectIndex ? hit.onClick : undefined}
            onPointerDown={onSelectIndex ? undefined : () => select(selected === i ? null : i)} />
        })}
      </svg>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-border/70 pt-2.5 text-xs wrap-anywhere tabular-nums">
        <span className="mr-auto font-medium text-foreground">{labels[active]}</span>
        {readings.map((r, i) => (
          <span key={i} className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5 text-muted-foreground">
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: r.color }} />
            {r.name}<strong className="font-semibold text-foreground">{r.text}</strong>
          </span>
        ))}
      </div>
    </div>
  )
}
