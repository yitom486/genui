import { useEffect, useState } from 'react'
import type { GenUiStreamResult } from '@yitom/genui-core'
import { Button } from '@yitom/genui-react/primitives/button'
import { defaultPages, readingSource, remaining, title } from './library.js'
import { ReadingPlan } from './reading-plan.js'

const original = readingSource.split('\n')
const damaged = [...original.slice(0, 3), '{"type":}', ...original.slice(3)]
const initial = { pages: defaultPages, weekends: false }

function Schedule({ pages, weekends }: typeof initial) {
  const days = Math.ceil(remaining / pages)
  const perWeek = weekends ? 7 : 5
  const weeks = Math.ceil(days / perWeek)
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold">每周安排</h2>
        <p className="text-sm text-mint" aria-live="polite">{days} 个阅读日</p>
      </div>
      <div className="mt-7 grid grid-cols-[2rem_repeat(7,1fr)_3.4rem] items-center gap-1.5 text-center text-xs tabular-nums sm:gap-2">
        <span className="text-white/65">周次</span>
        {Array.from('一二三四五六日', day => <span className="text-white/65" key={day}>{day}</span>)}
        <span className="text-right text-white/65">合计</span>
        {Array.from({ length: weeks }, (_, week) => {
          const before = week * perWeek
          const total = Math.min(remaining - before * pages, perWeek * pages)
          return (
            <div className="contents" key={week}>
              <span className="font-mono text-white/75">{String(week + 1).padStart(2, '0')}</span>
              {Array.from({ length: 7 }, (_, weekday) => {
                const index = before + weekday
                const active = weekday < perWeek && index < days
                const last = active && index === days - 1
                const count = active ? Math.min(pages, remaining - index * pages) : 0
                return <span key={weekday}
                  aria-label={active ? count + ' 页' : '休息'}
                  className={'grid h-8 place-items-center rounded-md sm:h-9 ' +
                    (last ? 'bg-finish text-ink' : active ? 'bg-mint text-ink' : 'bg-white/10')}>
                  {active ? count : ''}
                </span>
              })}
              <span className="text-right">{total} 页</span>
            </div>
          )
        })}
      </div>
      <div className="mt-6 flex flex-wrap gap-5 text-xs text-white/80">
        <span><i className="mr-2 inline-block size-2 rounded-xs bg-mint" />阅读</span>
        <span><i className="mr-2 inline-block size-2 rounded-xs bg-finish" />读完</span>
        <span><i className="mr-2 inline-block size-2 rounded-xs bg-white/15" />不安排</span>
      </div>
    </>
  )
}

export function Preview() {
  const [expanded, setExpanded] = useState(false)
  const [withError, setWithError] = useState(false)
  const [report, setReport] = useState<GenUiStreamResult>()
  const [cursor, setCursor] = useState<number | null>(null)
  const [plan, setPlan] = useState(initial)
  const lines = withError ? damaged : original
  const streaming = cursor !== null
  const received = lines.slice(0, cursor ?? lines.length)
  const source = received.join('\n') + (streaming && received.length ? '\n' : '')
  useEffect(() => {
    if (cursor === null) return
    const handle = setTimeout(() => setCursor(cursor + 1 < lines.length ? cursor + 1 : null), 400)
    return () => clearTimeout(handle)
  }, [cursor, lines])
  return (
    <main className="mx-auto max-w-5xl px-5 pb-12 text-foreground sm:px-10">
      <header className="flex items-center justify-between border-b border-border py-5 sm:py-7">
        <div className="flex items-center gap-2 font-semibold">
          <span aria-hidden className="flex h-5 items-end gap-0.5">
            <i className="h-4 w-1.5 rounded-xs bg-primary" />
            <i className="h-5 w-1.5 rounded-xs bg-ink" />
            <i className="h-4 w-1.5 origin-bottom rotate-[-14deg] rounded-xs bg-finish" />
          </span>
          <span className="text-xl tracking-tight">GenUI</span>
          <span className="ml-1 font-mono text-xs font-normal text-muted-foreground">0.1.2</span>
        </div>
        <Button size="sm" variant="outline" disabled={streaming} className="rounded-full border-border px-4"
          onClick={() => { setPlan(initial); setCursor(0) }}>
          {streaming ? '正在生成…' : '重播生成过程'}
        </Button>
      </header>
      <section className="pb-6 pt-10 sm:pb-9 sm:pt-16">
        <p className="mb-4 text-sm font-semibold text-primary">阅读计划</p>
        <h1 className="text-[clamp(1.55rem,4.5vw,2.8rem)] font-bold tracking-tight text-balance">{title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">从周一开始，试着调整每天的页数，看看哪天能读完。</p>
      </section>
      <div className="grid overflow-hidden rounded-3xl border border-border bg-card shadow-sm md:grid-cols-[2fr_3fr]">
        <div className="min-w-0 p-6 sm:p-9">
          <ReadingPlan bare source={source} onParseResult={setReport}
            streaming={streaming}
            className="min-h-56 [&_p]:text-sm [&_span]:text-sm [&_input]:h-6 [&_.text-lg]:text-3xl [&_.text-lg]:text-primary [&_.rounded-xl]:mt-4 [&_.rounded-xl]:bg-muted/40 [&_.rounded-xl]:p-4"
            onStateChange={({ pages, weekends }) => {
              if (typeof pages === 'number' && pages > 0) setPlan({ pages, weekends: weekends === true })
            }} />
        </div>
        <section className="min-w-0 bg-ink p-5 text-white sm:p-9" aria-busy={streaming}>
          {streaming ? <p className="text-sm text-mint">正在读取第 {received.length + 1} 行，共 {lines.length} 行</p> : <Schedule {...plan} />}
        </section>
      </div>
      <footer className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>本地示例 · 数据只在当前页面计算</span>
        <Button variant="link" size="sm" className="px-0 text-xs" aria-expanded={expanded}
          aria-controls="stream" onClick={() => setExpanded(!expanded)}>
          {expanded ? '收起 JSONL' : '查看 JSONL'}
        </Button>
      </footer>
      <section id="stream" hidden={!expanded} className="mt-3 rounded-2xl border border-border bg-card p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">已接收 {received.length} 行，已应用 {report?.appliedLines ?? 0} 行</h2>
          <Button size="sm" variant="outline" className="border-border text-xs" disabled={streaming}
            onClick={() => setWithError(!withError)}>
            {withError ? '移除错误行' : '插入错误行'}
          </Button>
        </div>
        {expanded && <ol className="mt-3 space-y-2 text-xs leading-5">
          {received.map((line, index) => {
            const issue = report?.diagnostics.find(d => d.path === 'line:' + (index + 1))
            return (
              <li key={index} className={'flex gap-3 rounded-md px-3 py-2 ' +
                (issue ? 'bg-finish/30' : 'bg-muted/45')}>
                <span aria-hidden className="font-mono text-muted-foreground">{index + 1}</span>
                <div className="min-w-0">
                  <code className="wrap-anywhere">{line}</code>
                  {issue && <p role="status" className="mt-1 font-medium">第 {index + 1} 行 · {issue.message}</p>}
                </div>
              </li>
            )
          })}
        </ol>}
      </section>
    </main>
  )
}
