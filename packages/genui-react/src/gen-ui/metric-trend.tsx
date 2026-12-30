import { useId } from 'react'
import { lineRuns } from './chart-layout.js'

/** Preserve gaps and original x positions, even when isolated readings have no line. */
export function MetricTrend({ label, series: values, featured }: { label: string; series: Array<number | null>; featured?: boolean }) {
  const fill = useId()
  const numbers = values.filter(v => v !== null)
  if (numbers.length < 2) return null
  const min = Math.min(...numbers)
  const max = Math.max(...numbers)
  // Scale first to avoid overflow when readings span both limits of the number range.
  const scale = Math.max(Math.abs(min), Math.abs(max)) || 1
  const spread = max / scale - min / scale
  const runs = lineRuns(values).map(run => run.map(({ index, value }) => ({
    x: 3 + 114 * index / (values.length - 1),
    y: spread ? 33 - 29 * (value / scale - min / scale) / spread : 18,
  })))
  const last = runs.at(-1)!.at(-1)!
  const description = (label || '数值') + '趋势，首个有效值 ' + numbers[0] + '，末值 ' + numbers.at(-1)
    + '，最低 ' + min + '，最高 ' + max + (numbers.length < values.length ? '，部分数据缺失' : '')
  return (
    <svg viewBox="0 0 120 38" preserveAspectRatio="none" role="img" aria-label={description}
      className={featured ? 'h-20 w-full min-w-0 text-primary @xs:h-24'
        : 'my-auto h-10 w-full min-w-0 max-w-36 justify-self-end text-primary'}>
      <defs>
        <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.23" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.01" />
        </linearGradient>
      </defs>
      {runs.map((run, i) => {
        const first = run[0]!
        const end = run.at(-1)!
        if (run.length === 1) return <circle key={i} cx={first.x} cy={first.y} r={2} fill="currentColor" />
        const points = run.map(({ x, y }) => x.toFixed(2) + ',' + y.toFixed(2)).join(' ')
        return (
          <g key={i}>
            <polygon points={first.x + ',38 ' + points + ' ' + end.x + ',38'} fill={'url(#' + fill + ')'} />
            <polyline points={points} stroke="currentColor" fill="none" strokeWidth={1.8}
              vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        )
      })}
      <circle cx={last.x} cy={last.y} r={2.6} fill="currentColor" />
    </svg>
  )
}
