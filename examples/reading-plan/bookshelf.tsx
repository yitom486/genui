import { useState } from 'react'
import { GenUI } from '@yitom/genui-react'
import { Button } from '@yitom/genui-react/primitives/button'
import { Brand } from './brand.js'

const titles = [
  { title: '湖畔的气象站', genre: '自然', pages: 128, read: 109 },
  { title: '回到天文台', genre: '科幻', pages: 1024, read: 92 },
  { title: '街角的蓝色书店', genre: '小说', pages: 256, read: 256 },
  { title: '沿着河流走过四季', genre: '自然', pages: 310, read: 178 },
  { title: '藏在地图里的城市', genre: '旅行', pages: 176, read: 176 },
  { title: '星期三的邮局', genre: '小说', pages: 208, read: 64 },
]

const books = titles.map(({ title, genre, pages, read }) => ({
  title, genre, pages: pages.toLocaleString('en-US'), progress: Math.round(100 * read / pages) + '%',
}))
const reading = books.filter(book => book.progress !== '100%')
const done = books.filter(book => book.progress === '100%')

const catalog = {
  type: 'Stack', props: { gap: 'lg' }, children: [
    { type: 'Input', props: { id: 'query', label: '搜索书架', placeholder: '输入书名或分类，例如「自然」' } },
    { type: 'Segmented', props: { id: 'status', options: [
      { value: 'all', label: '全部' }, { value: 'reading', label: '在读' }, { value: 'done', label: '已读完' },
    ] } },
    { type: 'Table', props: {
      caption: '我的书目', pageSize: 4, search: '{{query}}', rows: '{{visibleBooks}}',
      columns: [
        { key: 'title', label: '书名' }, { key: 'genre', label: '分类' },
        { key: 'pages', label: '页数', align: 'right' }, { key: 'progress', label: '进度', align: 'right', format: 'progress' },
      ],
    } },
    { type: 'Text', props: { variant: 'caption', content: '点击列名排序，再点一次可反向排列。' } },
  ],
}

const plan = {
  type: 'Stack', props: { gap: 'lg' }, children: [
    { type: 'Card', props: { title: '这周想继续读哪几本？' }, children: [
      { type: 'Checklist', props: { id: 'picks', label: '选 1 至 2 本在读书目', minSelected: 1, maxSelected: 2, items: titles
        .filter(book => book.read < book.pages)
        .map(book => ({ id: book.title, label: book.title, note: '还剩 ' + (book.pages - book.read) + ' 页' })) } },
    ] },
    { type: 'Select', props: { id: 'time', label: '阅读时段', defaultValue: '晚间', options: ['清晨', '午休', '晚间'] } },
    { type: 'Input', props: { id: 'note', label: '阅读笔记', multiline: true, maxLength: 80,
      placeholder: '记下想读的章节或要讨论的问题', description: '选填，最多 80 个字符。计划只保留在当前页面。' } },
    { type: 'Callout', props: { title: '本周计划', content: '{{count(picks) > 0 ? time : "还未选书"}} · 已选 {{count(picks)}} 本' } },
    { type: 'Button', props: { label: '保存本周计划', action: 'submit' } },
  ],
}

export const bookshelfSource = [
  { state: { books, reading, done }, computed: {
    visibleBooks: "status == 'reading' ? reading : status == 'done' ? done : books",
  } },
  { type: 'Tabs', props: { id: 'view', label: '书架视图', tabs: [
    { id: 'catalog', label: '书目' }, { id: 'plan', label: '本周计划' },
  ] }, children: [catalog, plan] },
].map(row => JSON.stringify(row)).join('\n')

export function Bookshelf() {
  const [reset, setReset] = useState(0)
  const [saved, setSaved] = useState<{ titles: string[], slot: string, note: string }>()
  const [dark, setDark] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches)
  return (
    <div className={'report min-h-screen bg-background text-foreground' + (dark ? ' dark' : '')}>
      <main className="mx-auto max-w-3xl px-4 pb-8 sm:px-8">
        <header className="flex items-center justify-between gap-2 border-b border-border py-4 sm:py-6">
          <Brand />
          <div className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => setDark(!dark)}>{dark ? '浅色' : '深色'}</Button>
            <Button size="sm" variant="outline" className="rounded-full border-border px-4"
              onClick={() => { setSaved(undefined); setReset(n => n + 1) }}>重置示例</Button>
          </div>
        </header>
        <section className="flex items-end justify-between gap-4 py-6 sm:py-8">
          <div>
            <h1 className="text-[clamp(1.6rem,5vw,2.25rem)] leading-tight font-semibold tracking-tight">我的书架</h1>
            <p className="mt-2 text-sm text-muted-foreground">{reading.length} 本在读 · {done.length} 本已读完</p>
          </div>
          <div aria-hidden className="flex items-end gap-1 border-b-2 border-foreground/70 px-2">
            <span className="h-10 w-3 rounded-t-xs bg-primary" />
            <span className="h-14 w-4 rounded-t-xs bg-foreground pt-2"><i className="block h-1 border-y border-background" /></span>
            <span className="h-11 w-3 rounded-t-xs bg-finish" />
            <span className="h-12 w-4 origin-bottom -rotate-12 rounded-xs bg-primary pt-7"><i className="block h-1 border-y border-background" /></span>
          </div>
        </section>
        <GenUI key={reset} bare cardId="bookshelf" source={bookshelfSource}
          onSubmit={({ state }) => setSaved({
            titles: Array.isArray(state.picks) ? state.picks.map(String) : [],
            slot: String(state.time ?? ''), note: String(state.note ?? '').trim(),
          })}
          className="[&_[role=tablist]]:mb-5 [&_[role=tablist]]:pb-2 [&_[role=tab]]:px-4 [&_[role=tab]]:text-sm" />
        {saved && (
          <section role="status" className="mt-5 space-y-2 rounded-xl border border-border bg-card p-4 text-sm wrap-anywhere">
            <h2 className="font-semibold text-primary">已保存的计划 · {saved.slot}</h2>
            <p>{saved.titles.map(title => '《' + title + '》').join('、')}</p>
            {saved.note && <p className="whitespace-pre-wrap text-muted-foreground">{saved.note}</p>}
          </section>
        )}
        <footer className="mt-7 border-t border-border pt-4 text-xs text-muted-foreground">模拟书目 · 搜索与笔记仅在本页处理</footer>
      </main>
    </div>
  )
}
