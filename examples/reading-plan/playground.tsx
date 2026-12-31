import { useEffect, useRef, useState } from 'react'
import { createGenUiLibrary, GenUiQueryCache, genUiExample, type GenUiTools, type GenUiStreamResult } from '@yitom/genui-core'
import { GenUI, GenUiTheme, type GenUiSourceDiagnostics, type GenUiState } from '@yitom/genui-react'
import { Button } from '@yitom/genui-react/primitives/button'
import { Textarea } from '@yitom/genui-react/primitives/textarea'
import { Brand } from './brand.js'
import { entries } from './catalog.js'

const library = createGenUiLibrary({})
const samples = (['dashboard', 'form', 'guide', 'comparison'] as const).map((intent, i) => ({
  type: intent, category: 'sample', label: ['阅读看板', '交互表单', '步骤指南', '方案对比'][i],
  source: genUiExample({ intent, channel: 'inline' }), signature: '',
  description: '编辑 JSONL，或点击模拟流式查看卡片逐行出现的过程。',
}))
const planTools: GenUiTools = {
  queries: { readingTarget: () => ({ pages: 240 }) },
  mutations: { savePlan: ({ args }) => {
    if (typeof args.days !== 'number' || !Number.isInteger(args.days) || args.days < 1) throw Error()
    return '模拟保存成功，预计 ' + args.days + ' 天读完'
  } },
}
const plan = {
  type: 'actions', category: 'sample', label: '查询与保存', signature: '',
  description: '调整每天阅读页数，再点击按钮。先查询剩余页数，再按预计天数模拟保存。全程在本地运行。',
  source: [
    { state: { receipt: '尚未保存' } },
    { type: 'Slider', props: { id: 'pages', label: '每天阅读', min: 5, max: 60, step: 5, defaultValue: 20, unit: '页' } },
    { type: 'Button', props: { label: '查询并模拟保存', actions: [
      { type: 'query', toolName: 'readingTarget', resultKey: 'target' },
      { type: 'mutation', toolName: 'savePlan', args: { days: '{{ceil(target.pages / pages)}}' }, resultKey: 'message' },
      { type: 'setState', patch: { receipt: '{{message}}' } },
    ] } },
    { type: 'Text', props: { content: '{{receipt}}' } },
  ].map(row => JSON.stringify(row)).join('\n'),
}
const libraryTools: GenUiTools = {
  queryCache: new GenUiQueryCache(15_000),
  queries: {
    inventory: async ({ args }) => ({
      copies: args.east ? 0 : 3,
      checked: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
    }),
  },
}
const inventory = { toolName: 'inventory', resultKey: 'stock', args: { east: '{{east}}' }, refreshMs: 3000 }
const live = {
  type: 'inventory', category: 'sample', label: '实时馆藏', signature: '',
  description: '切换总馆与东馆，再点击按钮查看借阅建议。模拟库存每 3 秒刷新，切回最近查看的分馆时优先使用缓存。',
  source: [
    { state: { stock: { copies: '…', checked: '查询中' }, advice: '', advisedEast: false } },
    { type: 'Switch', props: { id: 'east', label: '查看东馆', defaultValue: false } },
    { type: 'Text', props: { content: '{{east ? "东馆" : "总馆"}}可借 {{stock.copies}} 本' } },
    { type: 'Text', props: { content: '上次查询 {{stock.checked}}' } },
    { type: 'Button', props: { label: '查看借阅建议', actions: [
      { type: 'setState', when: 'stock.copies > 0', patch: { advice: '可直接到馆借阅', advisedEast: '{{east}}' } },
      { type: 'setState', when: 'stock.copies == 0', patch: { advice: '暂无余书，建议预约', advisedEast: '{{east}}' } },
    ] } },
    { type: 'Text', visibleWhen: 'east == advisedEast && advice != ""', props: { content: '{{advice}}' } },
  ].map(row => JSON.stringify(row)).join('\n'),
}
const all = [...samples, plan, live, ...entries]
const sections = [['sample', '业务案例'], ['layout', '布局'], ['display', '内容'], ['data', '数据'], ['input', '交互']]
const initial = () => all.find(item => item.type === location.hash.slice(1)) ?? samples[0]!

export function Playground() {
  const [item, select] = useState(initial)
  const [dark, setDark] = useState(false)
  const [open, setOpen] = useState(false)
  const drafts = useRef(new Map<string, string>())
  useEffect(() => {
    const navigate = () => { select(initial()); setOpen(false) }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  return (
    <GenUiTheme mode={dark ? 'dark' : 'light'} className="min-h-screen">
      <main className="mx-auto max-w-[1440px] px-3 pb-12 sm:px-7 lg:px-10">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-4">
          <Brand />
          <nav className="flex flex-wrap items-center gap-3 text-sm font-medium sm:gap-6" aria-label="站点导航">
            <a href="./studio.html">提示词</a>
            <a href="./report.html">阅读报告</a>
            <a href="https://github.com/yitom486/genui">GitHub</a>
            <Button variant="outline" size="sm" aria-pressed={dark} onClick={() => setDark(!dark)}>深色</Button>
          </nav>
        </header>
        <div className="grid min-w-0 items-start gap-5 pt-5 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
          <aside className="min-w-0 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-auto">
            <Button className="w-full justify-between lg:hidden" variant="outline" aria-expanded={open}
              onClick={() => setOpen(!open)}>示例与组件 · {entries.length}<span>{open ? '收起' : '展开'}</span></Button>
            <nav aria-label="组件目录" className={open ? 'block' : 'hidden lg:block'}>
              {sections.map(([key, title]) => <section key={key} className="mb-4 pr-2">
                <h2 className="px-2 py-2 text-xs font-semibold tracking-widest text-muted-foreground">{title}</h2>
                <div className="grid grid-cols-2 gap-0.5 lg:grid-cols-1">
                  {all.filter(c => c.category === key).map(c => (
                    <a key={c.type} href={'#' + c.type} aria-current={item.type === c.type ? 'page' : undefined}
                      onClick={() => setOpen(false)}
                      className="flex flex-wrap items-baseline justify-between gap-1 rounded-lg px-2 py-2 text-sm hover:bg-muted aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground">
                      {c.label}<span className="font-mono text-xs opacity-80">{c.type}</span>
                    </a>
                  ))}
                </div>
              </section>)}
            </nav>
          </aside>
          <Editor key={item.type} item={item} drafts={drafts.current} />
        </div>
      </main>
    </GenUiTheme>
  )
}

function Editor({ item, drafts }: { item: (typeof all)[number]; drafts: Map<string, string> }) {
  const [source, setSource] = useState(() => drafts.get(item.type) ?? item.source)
  const [position, seek] = useState<number | null>(null)
  const [parsed, setParsed] = useState<GenUiStreamResult>()
  const [snapshot, report] = useState<GenUiSourceDiagnostics>()
  const [state, setState] = useState<GenUiState>({})
  const [feedback, notify] = useState('')
  const [repair, toggle] = useState(true)
  const [revision, reset] = useState(0)
  const running = position !== null
  const edit = (next: string) => {
    drafts.set(item.type, next)
    setSource(next)
    notify('')
  }
  useEffect(() => {
    if (position === null) return
    const timer = window.setTimeout(() => {
      const end = source.indexOf('\n', position)
      seek(end < 0 ? null : end + 1)
    }, 320)
    return () => clearTimeout(timer)
  }, [position, source])
  const repairedLines = new Set(snapshot?.repairs.filter(r => r.path.startsWith('line:')).map(r => r.path))
  const messages = (parsed?.diagnostics ?? []).filter(d => !repairedLines.has(d.path))
  const notes = messages.filter(d => 'severity' in d && d.severity === 'info')
  const issues = [...messages.filter(d => !notes.includes(d)), ...(parsed?.spec ? library.validate(parsed.spec) : [])]
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(source)
      notify('已复制 JSONL')
    } catch {
      document.querySelector<HTMLTextAreaElement>('#source')?.select()
      notify('已选中源码，请手动复制')
    }
  }
  return (
    <article className="min-w-0">
      <div className="mb-4 text-xs font-semibold tracking-[0.16em] text-primary">GENUI PLAYGROUND</div>
      <h1 className="flex flex-wrap items-baseline gap-3 text-3xl font-semibold tracking-tight">
        {item.label}<span className="font-mono text-lg text-muted-foreground">{item.type}</span>
      </h1>
      <p className="my-3 text-sm leading-6 text-muted-foreground">{item.description}</p>
      {item.signature && <code className="mb-4 block rounded-xl bg-muted p-3 text-xs leading-5 [overflow-wrap:anywhere]">{item.signature}</code>}
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <section className="min-w-0 rounded-2xl border border-border bg-card p-3 sm:p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="source" className="font-semibold">JSONL</label>
            <div className="flex gap-1">
              <Button variant="ghost" size="sm" onClick={() => {
                seek(null); edit(item.source); reset(n => n + 1); setState({})
              }}>重置</Button>
              <Button size="sm" variant="outline" onClick={copy}>复制源码</Button>
            </div>
          </div>
          <Textarea id="source" spellCheck={false} readOnly={running} value={source} onChange={e => edit(e.target.value)}
            className="h-52 max-h-[65vh] min-w-0 resize-y border-border bg-background font-mono text-sm leading-6 [field-sizing:fixed] [overflow-wrap:anywhere] sm:h-80" />
          <div className="mt-3 flex flex-wrap justify-between gap-2">
            <Button size="sm" variant="outline" aria-pressed={repair} onClick={() => toggle(!repair)}>自动修复 · {repair ? '开' : '关'}</Button>
            <Button size="sm" disabled={!source.trim()} onClick={() => seek(running ? null : 0)}>{running ? '结束模拟' : '模拟流式'}</Button>
          </div>
          <p role="status" className="mt-3 text-xs text-muted-foreground">{feedback || '支持标准 JSONL 和紧凑行。内容仅在本页保留。'}</p>
        </section>
        <section className="min-w-0 rounded-2xl border border-border bg-card p-3 sm:p-5">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">实时预览</h2>
            <span className="text-xs text-muted-foreground">{running ? '正在生成' : repairedLines.size ? '修复后预览' : (parsed?.elementCount ?? 0) + ' 个元素'}</span>
          </div>
          <div className="min-h-28 min-w-0 [overflow-wrap:anywhere]" data-preview="">
            <GenUI key={revision} format="compact" bare strictComputed
              tools={item.type === live.type ? libraryTools : item.type === plan.type ? planTools : undefined}
              dataSource={item.type === live.type ? inventory : undefined} cardId={item.type} autoRepair={repair} streaming={running}
              source={position === null ? source : source.slice(0, position)}
              onParseResult={setParsed} onDiagnostics={report} onStateChange={setState}
              onSubmit={() => notify('已在本地模拟提交')} onAction={name => notify('本地操作 · ' + name)} />
          </div>
          <h2 className="mt-5 border-t border-border pt-4 text-sm font-semibold">输入诊断</h2>
          <div className="mt-2 space-y-2 text-xs leading-5 [overflow-wrap:anywhere]" aria-live="polite">
            {!issues.length && !running && !repairedLines.size && parsed?.spec && <p className="text-primary">解析通过</p>}
            {!parsed?.spec && !running && !repairedLines.size && <p className="text-destructive">请检查输入是否为完整的 JSON 或 JSONL。</p>}
            {notes.map((d, i) => <p key={i} className="text-muted-foreground">{d.message}</p>)}
            {issues.map((d, i) => <p key={i} className="text-destructive">{d.path} · {d.message}</p>)}
            {snapshot?.repairs.map((r, i) => <p key={i} className="text-primary">已修复 {r.path} · {r.reason}</p>)}
          </div>
          <h2 className="mt-4 text-sm font-semibold">交互状态</h2>
          <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-muted p-3 font-mono text-xs [overflow-wrap:anywhere]">{JSON.stringify(state, null, 2)}</pre>
        </section>
      </div>
      <footer className="mt-6 flex flex-wrap gap-4 text-sm text-primary">
        <a href="./reading.html">阅读计划示例 ↗</a><a href="./bookshelf.html">书架与计划 ↗</a>
        <a href="https://github.com/yitom486/genui/tree/main/packages/genui-react">React 接入文档 ↗</a>
      </footer>
    </article>
  )
}
