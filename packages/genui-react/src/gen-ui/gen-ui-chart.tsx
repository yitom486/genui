import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { axisLabels, chartScale, lineRuns, measurement, tickLabel } from './chart-layout.js'
import { cn } from '../primitives/cn.js'
import { GenUiExtraChart } from './gen-ui-chart-extra.js'

export interface GenUiChartSeries {
  key: string
  label?: string
  color?: string
}

export interface GenUiChartProps {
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

/**
 * 零外部重依赖、原生主题变量驱动的交互式 SVG 图表（支持 14 种主流图表）。
 * 同步渲染、无 ResizeObserver 零高陷阱，适配全部浅色/深色主题。
 */
export function GenUiChart({
  chartType = 'bar',
  title,
  data,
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
  className,
}: GenUiChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const kind = (chartType || 'bar').toLowerCase().replace(/[\s_-]/g, '')
  const safeData = useMemo(() => Array.isArray(data)
    ? data.slice(0, 40).filter(row => row && typeof row === 'object')
    : [], [data])
  const { xKey, series } = useMemo(() => {
    const declared = Array.isArray(seriesProp)
      ? seriesProp.filter(s => s && typeof s.key === 'string').map(s => ({
          key: s.key,
          label: typeof s.label === 'string' ? s.label : undefined,
          color: typeof s.color === 'string' ? s.color : undefined,
        }))
      : undefined
    return inferKeys(safeData, xKeyProp, declared)
  }, [safeData, xKeyProp, seriesProp])

  const height = Math.min(360, Math.max(150, typeof heightProp === 'number' && Number.isFinite(heightProp) ? heightProp : 210))

  const hasGaugeDirectValue = kind === 'gauge' && typeof value === 'number' && Number.isFinite(value)
  const canRenderExtra = EXTRA_CHART_KINDS.has(kind) && (hasGaugeDirectValue || (safeData.length > 0 && (series.length > 0 || kind === 'scatter')))

  if (canRenderExtra) {
    return (
      <GenUiExtraChart
        kind={kind}
        title={title}
        data={safeData}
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

  if (safeData.length === 0 || series.length === 0) {
    return (
      <div className={cn('rounded-lg border border-border/50 bg-muted/20 px-3 py-4 text-center text-[11px] text-muted-foreground', className)}>
        {title ? <p className="mb-1 font-medium text-foreground">{title}</p> : null}
        暂无可绘制的数据点
      </div>
    )
  }

  // ── Pie / Donut ──
  if (kind === 'pie' || kind === 'donut') {
    const primaryKey = series[0]!.key
    const slices = safeData.map((row, idx) => ({
      label: String(row[xKey] ?? `#${idx + 1}`),
      value: Math.max(0, asNumber(row[primaryKey])),
      color: (typeof row.color === 'string' && row.color) || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length]!,
    }))
    const total = slices.reduce((sum, s) => sum + s.value, 0)
    let cursor = 0
    const arcs = slices.map((slice, idx) => {
      const start = cursor
      const share = total > 0 ? slice.value / total : 0
      const sweep = share * 360
      cursor += sweep
      return { ...slice, idx, start, end: cursor, pct: (share * 100).toFixed(1) }
    })
    const active = hoverIdx != null ? arcs[hoverIdx] : null

    return (
      <div className={cn('rounded-lg border border-border/50 bg-card/60 p-3', className)} data-testid="gen-ui-chart" data-chart-type={kind}>
        {title ? <p className="mb-2 text-xs font-semibold text-foreground">{title}</p> : null}
        <div className="flex flex-wrap items-center gap-4">
          <svg viewBox="0 0 180 180" className="mx-auto w-40 max-w-full shrink-0 select-none" role="img" aria-label={title ?? '饼图'}>
            {arcs.filter(arc => arc.value > 0).map((arc) => (
              <path
                key={`${arc.label}-${arc.idx}`}
                d={describeArc(90, 90, hoverIdx === arc.idx ? 78 : 74, kind === 'donut' ? 42 : 0, arc.start, arc.end)}
                fill={arc.color}
                className="cursor-pointer motion-safe:transition-opacity motion-safe:duration-150"
                opacity={hoverIdx == null || hoverIdx === arc.idx ? 0.92 : 0.45}
                onMouseEnter={() => setHoverIdx(arc.idx)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            ))}
            {kind === 'donut' ? (
              <g textAnchor="middle">
                <text x="90" y="86" className="fill-foreground text-[13px] font-semibold">
                  {active ? `${active.pct}%` : formatNum(total)}
                </text>
                <text x="90" y="102" className="fill-muted-foreground text-[9px]">
                  {active ? active.label.slice(0, 10) : '总计'}
                </text>
              </g>
            ) : null}
          </svg>
          <ul className="min-w-0 flex-[1_1_140px] space-y-1.5 text-[11px]">
            {arcs.map((arc) => (
              <li
                key={`${arc.label}-${arc.idx}`}
                onMouseEnter={() => setHoverIdx(arc.idx)}
                onMouseLeave={() => setHoverIdx(null)}
                className={cn(
                  'flex items-center justify-between gap-2 rounded px-1.5 py-0.5 transition-colors',
                  hoverIdx === arc.idx ? 'bg-muted/70' : '',
                )}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="size-2.5 shrink-0 rounded-xs" style={{ backgroundColor: arc.color }} />
                  <span className="truncate text-foreground/90">{arc.label}</span>
                </span>
                <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                  {formatNum(arc.value)} ({arc.pct}%)
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    )
  }

  return (
    <CartesianChart kind={kind} title={title} data={safeData} xKey={xKey} series={series} height={height}
      unit={unit} threshold={Number.isFinite(threshold) ? threshold : undefined}
      thresholdLabel={thresholdLabel} className={className} />
  )
}

type CartesianProps = GenUiChartProps & { kind: string, series: GenUiChartSeries[], xKey: string, height: number }

function CartesianChart({ kind, title, data, xKey, series, unit, threshold, thresholdLabel, height, className }: CartesianProps) {
  const id = useId()
  const container = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(360)
  const [selected, setSelected] = useState<number | null>(null)
  const [hover, setHover] = useState<number | null>(null)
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
  const active = Math.min(hover ?? selected ?? last, last)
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
        tabIndex={0} role="slider" aria-label={title || '图表读数'} aria-valuemin={1} aria-valuemax={data.length}
        aria-valuenow={active + 1} aria-valuetext={[labels[active], ...readings.map(r => r.name + ' ' + r.text)].join('，')}
        onPointerLeave={() => setHover(null)}
        onKeyDown={event => {
          let next: number | null
          switch (event.key) {
            case 'ArrowLeft': case 'ArrowDown': next = Math.max(0, active - 1); break
            case 'ArrowRight': case 'ArrowUp': next = Math.min(last, active + 1); break
            case 'Home': next = 0; break
            case 'End': next = last; break
            case 'Escape': next = null; break
            default: return
          }
          event.preventDefault()
          setHover(null)
          setSelected(next)
        }}>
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
          return <rect key={i} x={start} y={0} width={end - start} height={height} fill="transparent"
            onPointerEnter={event => { if (event.pointerType === 'mouse') setHover(i) }}
            onPointerDown={() => { setHover(null); setSelected(i) }} />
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
