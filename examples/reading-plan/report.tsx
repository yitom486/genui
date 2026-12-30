import { useEffect, useState } from 'react'
import { GenUI } from '@yitom/genui-react'
import { Button } from '@yitom/genui-react/primitives/button'
import { Brand } from './brand.js'

const pages = [320, 410, 370, 545, 615, 455, 680, 590, 480, 705, 550, 760]
const prior = [270, 315, 295, 420, 365, 415, 590, 490, 510, 430, 555, 595]
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
const labels = ['第一季度', '第二季度', '第三季度', '第四季度']
const quarters = (values: number[]) => labels.map((quarter, i) => ({
  quarter, pages: sum(values.slice(i * 3, i * 3 + 3)),
}))
const goal = 500
const total = sum(pages)
const completed = pages.filter(n => n >= goal).length
const data = pages.map((value, i) => ({ month: (i + 1) + '月', quarter: labels[Math.floor(i / 3)], current: value, prior: prior[i] }))

const quarterData = quarters(pages).map(({ quarter, pages: current }, i) => ({
  quarter, current, prior: sum(prior.slice(i * 3, i * 3 + 3)),
}))
const totals = pages.map((_, i) => sum(pages.slice(0, i + 1)))
const milestones = pages.map((_, i) => pages.slice(0, i + 1).filter(n => n >= goal).length)
const measureColumns = [
  { key: 'current', label: '今年', align: 'right' }, { key: 'prior', label: '去年', align: 'right' },
]
const filter = { quarter: '{{chosenQuarter}}' }
const caption = "{{chosenQuarter ? chosenQuarter : '全年'}}"

export const reportLines = [
  { id: 'root', type: 'Stack', props: { gap: 'lg' }, children: ['totals', 'plots', 'details'] },
  { id: 'totals', type: 'Grid', props: { columns: 2, gap: 'md' }, children: [
    { type: 'Metric', props: { label: '累计阅读', value: total.toLocaleString('en-US') + ' 页', sparkline: totals,
      trend: 'up', delta: '+' + Math.round((total / sum(prior) - 1) * 100) + '%', hint: '去年同期 ' + sum(prior).toLocaleString('en-US') + ' 页' } },
    { type: 'Metric', props: { label: '累计达标月份', value: completed + ' / 12 个月', sparkline: milestones, hint: '每月目标 ' + goal + ' 页' } },
  ] },
  { id: 'plots', type: 'Grid', props: { columns: 3, spans: [2, 1], gap: 'lg' }, children: ['trend', 'quarterly'] },
  { id: 'trend', type: 'Stack', children: [
    { type: 'Segmented', props: { id: 'view', defaultValue: 'area', options: [
      { value: 'area', label: '面积图' }, { value: 'line', label: '折线图' }, { value: 'bar', label: '柱状图' },
      { value: 'heatmap', label: '热力图' }, { value: 'radar', label: '雷达图' },
    ] } },
    { type: 'Chart', props: { title: '每月阅读量', chartType: '{{view}}', data, xKey: 'month', unit: '页', height: 288, compactHeight: 182,
      series: [{ key: 'current', label: '今年' }, { key: 'prior', label: '去年' }],
      threshold: goal, thresholdLabel: '月目标 ' + goal + ' 页' } },
    { type: 'Text', props: { content: '点选月份看读数，或按 Tab 聚焦后用方向键切换。' } },
  ] },
  { state: { currentQuarters: quarters(pages), priorQuarters: quarters(prior) },
    computed: { share: "year == 'prior' ? priorQuarters : currentQuarters" } },
  { id: 'quarterly', type: 'Stack', children: [
    { type: 'Segmented', props: { id: 'year', options: [
      { value: 'current', label: '今年' }, { value: 'prior', label: '去年' },
    ] } },
    { type: 'Chart', props: { title: '各季度阅读量占比', chartType: 'donut',
      data: '{{share}}', xKey: 'quarter', yKey: 'pages', unit: '页', selectionKey: 'chosenQuarter' } },
    { type: 'Text', props: { content: '选季度筛选下表，再次点选或按 Esc 清除。' } },
  ] },
  { id: 'details', type: 'Tabs', props: { label: '阅读记录', tabs: [
    { id: 'months', label: '月度明细', content: { type: 'Table', props: {
      caption: caption + '阅读明细（页）', rows: data, filter, pageSize: 4,
      columns: [{ key: 'month', label: '月份' }, { key: 'quarter', label: '季度' }, ...measureColumns],
    } } },
    { id: 'quarters', label: '季度汇总', content: { type: 'Table', props: {
      caption: caption + '阅读汇总（页）', rows: quarterData, filter,
      columns: [{ key: 'quarter', label: '季度' }, ...measureColumns],
    } } },
  ] } },
].map(row => JSON.stringify(row))

export function Report() {
  const [step, setStep] = useState(reportLines.length)
  const [dark, setDark] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches)
  const streaming = step < reportLines.length
  useEffect(() => {
    if (!streaming) return
    const timer = setTimeout(() => setStep(step + 1), 500)
    return () => clearTimeout(timer)
  }, [step, streaming])
  const source = reportLines.slice(0, step).join('\n') + (streaming && step ? '\n' : '')

  return (
    <div className={'report min-h-screen bg-background text-foreground' + (dark ? ' dark' : '')}>
      <main className="mx-auto max-w-6xl px-4 pb-10 sm:px-8">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-4 sm:py-6">
          <Brand />
          <div className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => setDark(!dark)}>{dark ? '浅色' : '深色'}</Button>
            <Button size="sm" variant="outline" className="rounded-full border-border px-4"
              onClick={() => setStep(0)} disabled={streaming}>
              {streaming ? '正在生成…' : '重播生成过程'}
            </Button>
          </div>
        </header>
        <section className="py-5 sm:py-7">
          <p className="mb-2 text-sm font-medium text-primary">2026 年度阅读报告</p>
          <h1 className="text-[clamp(1.5rem,5vw,2.3rem)] leading-tight font-semibold tracking-tight text-balance">
            平均每月读了 {total / pages.length} 页
          </h1>
        </section>
        <GenUI bare cardId="reading-report" streaming={streaming} source={source}
          className="[&_[role=radio]]:min-h-8 [&_[role=radio]]:px-1.5 sm:[&_[role=radio]]:px-4 [&_td]:whitespace-nowrap [&_[role=radio]]:text-xs" />
        <footer className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs text-muted-foreground">
          <span>本地示例 · 模拟阅读记录</span>
          <span role="status">已接收 {step} / {reportLines.length} 行 JSONL</span>
        </footer>
      </main>
    </div>
  )
}
