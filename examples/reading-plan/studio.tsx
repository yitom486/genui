import { useMemo, useState } from 'react'
import {
  buildGenUiInlinePrompt, buildGenUiPresentResult, buildGenUiPrompt, buildGenUiToolDescription,
  createGenUiLibrary, genUiExample, parseGenUiStream, repairGenUiSpec, toInlinePresentGenUi,
  type GenUiPromptOptions, type GenUiSpec,
} from '@yitom/genui-core'
import { GenUiCard, GenUiTheme, type GenUiThemeProps } from '@yitom/genui-react'
import { Button } from '@yitom/genui-react/primitives/button'
import { Brand } from './brand.js'

const library = createGenUiLibrary({})
const tasks = [
  ['dashboard', '数据看板'], ['comparison', '方案对比'], ['form', '交互表单'], ['guide', '步骤指南'],
] as const
const themes = [['forest', '松绿'], ['indigo', '靛蓝'], ['amber', '琥珀']] as const
const channels = [['inline', '正文流'], ['tool', '工具调用']] as const

// Inject three common mistakes into a copy. The actual prompts always include a valid example.
function withMistakes(spec: GenUiSpec): GenUiSpec {
  const copy = structuredClone(spec)
  copy.elements.layout!.props = { columns: 'auto' }
  const chart = copy.elements.days!
  chart.props = { ...chart.props, chartType: 'column', series: [{ key: 'Pages', label: '页数' }] }
  return copy
}

function inspect(options: GenUiPromptOptions) {
  const source = genUiExample(options)
  const tool = options.channel === 'tool'
  const args = tool ? buildGenUiPresentResult(JSON.parse(source)) : null
  const card = args ? (args.ok ? args.value : null)
    : toInlinePresentGenUi(options.intent, parseGenUiStream(source, { closed: true, format: options.format }))
  if (!card) throw new Error('Invalid GenUI sample')
  const raw = options.intent === 'dashboard' && options.detail !== 'brief' ? withMistakes(card.spec) : card.spec
  const { spec, repairs } = repairGenUiSpec(raw)
  const prompt = buildGenUiPrompt(options)
  const full = tool ? buildGenUiToolDescription() : buildGenUiInlinePrompt()
  return { card, raw, spec, repairs, prompt, full }
}

export function Studio() {
  const [intent, setIntent] = useState<GenUiPromptOptions['intent']>('dashboard')
  const [channel, setChannel] = useState<'inline' | 'tool'>('inline')
  const [compact, setCompact] = useState(false)
  const [brief, setBrief] = useState(false)
  const [palette, setPalette] = useState<GenUiThemeProps['palette']>('forest')
  const [dark, setDark] = useState(false)
  const [repair, setRepair] = useState(true)
  const [open, setOpen] = useState(false)
  const { card, raw, spec, repairs, prompt, full } = useMemo(() => inspect(
    channel === 'tool' ? { intent, channel } : {
      intent, channel, format: compact ? 'compact' : 'jsonl', detail: brief ? 'brief' : 'full',
    },
  ), [intent, channel, compact, brief])
  const result = useMemo(() => ({ ...card, spec: repair ? spec : raw }), [card, spec, raw, repair])
  const issues = library.validate(result.spec)
  const percent = Math.round(100 * prompt.length / full.length)
  return (
    <main className="mx-auto max-w-7xl px-4 pb-12 text-foreground sm:px-9">
      <header className="flex items-center justify-between gap-3 border-b border-border py-5 sm:py-7">
        <Brand />
        <span className="text-xs text-muted-foreground">本地示例 · 未调用模型</span>
      </header>
      <div className="flex flex-wrap items-end justify-between gap-5 py-7 sm:py-10">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-4xl">生成预览</h1>
          <p className="mt-2 text-sm text-muted-foreground">挑一个任务，查看模型提示词和对应的交互示例。</p>
        </div>
        <div role="group" aria-label="任务" className="grid w-full grid-cols-2 gap-1 rounded-2xl bg-muted p-1 sm:w-auto sm:grid-cols-4">
          {tasks.map(([key, label]) => (
            <Button key={key} size="sm" variant={intent === key ? 'default' : 'ghost'}
              className="rounded-xl px-4" aria-pressed={intent === key}
              onClick={() => { setIntent(key); setRepair(true) }}>{label}</Button>
          ))}
        </div>
      </div>
      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <section className="min-w-0 overflow-hidden rounded-3xl border border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-6">
            <h2 className="font-semibold">{card.title}</h2>
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="预览配色">
              {themes.map(([key, label]) => (
                <Button key={key} variant="ghost" size="sm" className="gap-1.5 rounded-full px-2 aria-pressed:bg-muted"
                  aria-pressed={key === palette} onClick={() => setPalette(key)}>
                  <i aria-hidden className={'size-2 rounded-full ' + (key === 'forest' ? 'bg-primary' : key === 'indigo' ? 'bg-indigo-600' : 'bg-amber-600')} />
                  {label}
                </Button>
              ))}
              <Button size="sm" variant="outline" className="ml-1 rounded-full border-border" aria-pressed={dark}
                onClick={() => setDark(!dark)}>深色</Button>
            </div>
          </div>
          <GenUiTheme palette={palette} mode={dark ? 'dark' : 'light'} className="min-h-64 p-4 sm:p-7">
            <GenUiCard key={intent + (channel === 'inline' && brief ? '-brief' : '')} bare zoomable result={result} />
          </GenUiTheme>
        </section>
        <aside className="grid min-w-0 gap-5 md:grid-cols-2 xl:grid-cols-1">
          <section className="min-w-0 rounded-3xl bg-ink p-5 text-white sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">提示词</h2>
              <div role="group" aria-label="输出格式" className="flex rounded-full bg-white/10 p-1">
                {channels.map(([key, label]) => (
                  <Button key={key} size="xs" variant="ghost" className="rounded-full hover:bg-white/15 hover:text-white aria-pressed:bg-mint aria-pressed:text-ink"
                    aria-pressed={channel === key} onClick={() => setChannel(key)}>{label}</Button>
                ))}
              </div>
            </div>
            {channel === 'inline' && (
              <div role="group" aria-label="正文选项" className="mt-4 flex flex-wrap gap-2">
                <Button size="xs" variant="ghost" aria-pressed={compact} onClick={() => setCompact(!compact)}
                  className="rounded-full bg-white/10 aria-pressed:bg-mint aria-pressed:text-ink">紧凑行</Button>
                <Button size="xs" variant="ghost" aria-pressed={brief} onClick={() => setBrief(!brief)}
                  className="rounded-full bg-white/10 aria-pressed:bg-mint aria-pressed:text-ink">短提示</Button>
              </div>
            )}
            <p className="mt-5 text-sm text-white/85">比完整提示词短 <strong className="ml-1 text-3xl text-mint tabular-nums">{100 - percent}%</strong></p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/20">
              <div className="h-full rounded-full bg-mint" style={{ width: percent + '%' }} />
            </div>
            <p className="mt-2 text-xs text-white/80">当前 {prompt.length} 字符 · 完整 {full.length} 字符</p>
            <Button className="mt-5 w-full rounded-xl bg-white/10 text-white hover:bg-white/20" size="sm"
              aria-expanded={open} aria-controls="prompt" onClick={() => setOpen(!open)}>{open ? '收起提示词' : '展开提示词'}</Button>
          </section>
          <section className="min-w-0 rounded-3xl border border-border bg-card p-5 sm:p-6">
            <h2 className="flex flex-wrap items-center justify-between gap-2 font-semibold">
              生成校验
              <span role="status" className={'text-sm ' + (issues.length ? 'text-destructive' : 'text-primary')}>
                {issues.length ? issues.length + ' 个问题' : '校验通过'}
              </span>
            </h2>
            {repairs.length ? <>
              <p className="mt-3 text-sm text-muted-foreground">示例含三处错误。自动布局会同时调整列数和列宽。</p>
              <ul className="mt-4 space-y-2 text-xs">
                {repairs.map(row => <li key={row.path} className="flex flex-wrap justify-between gap-1">
                  <code title={row.path}>{row.path.split('.props.')[1]}</code>
                  <span className="font-mono text-muted-foreground">{row.before ?? '未设'} → {typeof row.after === 'string' ? row.after : JSON.stringify(row.after)}</span>
                </li>)}
              </ul>
              <Button className="mt-5 w-full rounded-xl border-border" size="sm" variant="outline"
                onClick={() => setRepair(!repair)}>{repair ? '查看原始效果' : '应用修复'}</Button>
            </> : <p className="mt-3 text-sm text-muted-foreground">这份示例无需修复。使用常规提示的数据看板可对照修复效果。</p>}
          </section>
        </aside>
        <pre id="prompt" hidden={!open} className="min-w-0 rounded-2xl border border-border bg-card p-5 text-xs leading-6 wrap-anywhere whitespace-pre-wrap xl:col-span-2">{prompt}</pre>
      </div>
    </main>
  )
}
