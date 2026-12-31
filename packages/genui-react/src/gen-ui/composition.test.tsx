// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GenUI } from '../source.js'
import type { GenUiCatalog } from './gen-ui-types.js'

let node: HTMLDivElement
let root: Root
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node, { onCaughtError: () => {} })
})
afterEach(() => {
  act(() => root.unmount())
  node.remove()
  vi.unstubAllGlobals()
})

it('lets users correct a zero denominator without presenting a fake zero in strict mode', () => {
  const source = JSON.stringify({ type: 'Stack', computed: { rate: '10 / (open ? 2 : 0)' }, children: [
    { type: 'Switch', props: { id: 'open', label: '启用' } },
    { type: 'Metric', props: { label: '比率', value: '{{rate}}' } },
  ] })
  act(() => root.render(<GenUI source={source} strictComputed bare />))
  expect(node.textContent).toContain('除数')
  expect(node.textContent).not.toContain('比率0')
  act(() => node.querySelector<HTMLButtonElement>('[role=switch]')!.click())
  expect(node.textContent).not.toContain('除数')
  expect(node.textContent).toContain('比率5')
})

it('rejects oversized text when the host requires complete data', () => {
  const source = JSON.stringify({ type: 'Text', props: { content: 'a'.repeat(8001) } })
  act(() => root.render(<GenUI source={source} onTruncation="reject" bare />))
  expect(node.textContent).toContain('已停止展示')
})

it('distinguishes input, retained and displayed counts and clears a repaired chart', () => {
  const data = Array.from({ length: 600 }, (_, i) => ({ x: String(i), y: i }))
  const source = JSON.stringify({ id: 'plot', type: 'Chart', props: { rows: data } })
  act(() => root.render(<GenUI cardId="card" source={source} bare autoRepair />))
  expect(node.textContent).toContain('数据不完整')
  expect(node.textContent).toContain('输入 600 项，仅保留 500 项')
  expect(node.textContent).toContain('仅显示前 40 条，原始输入 600 条')
  expect(node.textContent).not.toContain('共 500 条')
  act(() => root.render(<GenUI cardId="card" source={source} bare patches={[{
    schemaVersion: 1, kind: 'gen-ui-patch', targetId: 'card',
    patch: { upsertElements: { plot: { type: 'Chart', props: { data: data.slice(0, 45) } } } },
  }]} />))
  expect(node.textContent).not.toContain('数据不完整')
  expect(node.textContent).toContain('共 45 条')
})

it('keeps a warning visible when a truncated state hides the root and blocks strict previews', () => {
  const source = JSON.stringify({ type: 'Text', visibleWhen: 'sum(flags) > 0',
    props: { content: '发现异常' }, state: { flags: [...Array(500).fill(0), 1] } })
  act(() => root.render(<GenUI source={source} bare />))
  expect(node.textContent).toContain('输入 501 项，仅保留 500 项')
  act(() => root.render(<GenUI source={source} bare onArrayTruncation="reject" />))
  expect(node.textContent).toContain('已停止展示')
  expect(node.querySelector('[data-gen-ui-fields]')).toBeNull()
})

it('labels filtering on partial state and rejects truncated patches in strict mode', () => {
  const source = JSON.stringify({ type: 'Table', props: { rows: '{{records}}', pageSize: 5, search: 'missing' } })
  const patches = [{ schemaVersion: 1, kind: 'gen-ui-patch', targetId: 'card',
    patch: { state: { records: Array(600).fill({ name: 'A' }) } } }] as const
  act(() => root.render(<GenUI cardId="card" source={source} patches={patches} bare />))
  expect(node.textContent).toContain('已载入 500 条，原始输入 600 条')
  expect(node.textContent).toContain('已载入的数据中没有匹配的记录')
  act(() => root.render(<GenUI cardId="card" source={source} patches={patches} bare onArrayTruncation="reject" />))
  expect(node.textContent).toContain('已停止展示')
  expect(node.querySelector('table')).toBeNull()
})

it('isolates renderer errors, hides raw exceptions and recovers on a later line', () => {
  const catalog: GenUiCatalog = {
    Reading: ({ props }) => {
      if (typeof props.pages !== 'number') throw new Error('internal debug data')
      return <strong>{props.pages} 页</strong>
    },
  }
  const partial = [
    '{"id":"root","type":"Grid","children":["a","b"]}',
    '{"id":"a","type":"Text","props":{"content":"正常内容"}}',
    '{"id":"b","type":"Reading"}',
    '',
  ].join('\n')
  const render = (source: string) => act(() => root.render(<GenUI source={source} bare streaming catalog={catalog} />))
  render(partial)
  expect(node.textContent).toContain('正常内容')
  expect(node.textContent).not.toContain('internal debug data')
  expect(node.querySelector('[role="status"]')?.textContent).toContain('Reading')
  render(partial + '{"id":"b","type":"Reading","props":{"pages":18}}\n')
  expect(node.textContent).toContain('正常内容')
  expect(node.textContent).toContain('18 页')
  expect(node.querySelector('[role="status"]')).toBeNull()
})

it('links a stepper to its panel and keeps keyboard focus and form values across nested steps', () => {
  const source = JSON.stringify({
    type: 'Stepper', props: { id: 'stage', steps: [{ title: '选择' }, { title: '预览' }] },
    children: [
      { type: 'Switch', props: { id: 'weekends', label: '周末阅读' } },
      { type: 'Text', props: { content: "每周 {{weekends ? 7 : 5}} 天" } },
    ],
  })
  act(() => root.render(<GenUI bare source={source} />))
  const steps = node.querySelectorAll<HTMLButtonElement>('[role="tab"]')
  expect(Array.from(steps, step => step.tabIndex)).toEqual([0, -1])
  act(() => node.querySelector<HTMLButtonElement>('[role="switch"]')!.click())
  act(() => { steps[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })) })
  expect(document.activeElement === steps[1]).toBe(true)
  const panel = node.querySelector('[role="tabpanel"]')!
  expect(steps[1]!.getAttribute('aria-controls')).toBe(panel.id)
  expect(panel.getAttribute('aria-labelledby')).toBe(steps[1]!.id)
  expect(panel.textContent).toContain('每周 7 天')
  act(() => { steps[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true })) })
  expect(node.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('true')
})

it('keeps the expanded accordion item attached to its id when the list is reordered', () => {
  const render = (ids: string[]) => act(() => root.render(<GenUI bare source={JSON.stringify({
    type: 'Accordion', props: { items: ids.map(id => ({ id, title: id, content: id + ' details' })) },
  })} />))
  render(['A', 'B'])
  act(() => node.querySelector('button')!.click())
  render(['B', 'A'])
  expect(node.textContent).toContain('A details')
  expect(node.textContent).not.toContain('B details')
  const button = node.querySelector('[aria-expanded="true"]')!
  const target = document.getElementById(button.getAttribute('aria-controls')!)!
  expect(target.textContent).toContain('A details')
})

it('reserves declared slots while streaming, preserves mounted siblings and removes unfilled slots at the end', () => {
  const start = '{"id":"root","type":"Grid","children":["first","second","third"]}\n'
    + '{"id":"second","type":"Text","props":{"content":"已经到达"}}\n'
  const render = (source: string, streaming: boolean) => act(() => root.render(<GenUI source={source} bare streaming={streaming} />))
  render(start, true)
  const slots = () => node.querySelectorAll('[data-gen-ui-pending]')
  expect(slots()).toHaveLength(2)
  const sibling = slots()[0]!.nextElementSibling
  expect(sibling?.textContent).toBe('已经到达')
  expect(slots()[0]!.getAttribute('aria-hidden')).toBe('true')
  const more = start + '{"id":"first","type":"Text","props":{"content":"第一项"}}\n'
  render(more, true)
  expect(slots()).toHaveLength(1)
  expect(slots()[0]!.previousElementSibling).toBe(sibling)
  render(more, false)
  expect(slots()).toHaveLength(0)
  expect(node.textContent).toContain('第一项')
})

it('does not reserve hidden components or create an unbounded list of placeholders', () => {
  const source = JSON.stringify({ type: 'Grid', children: [
    { type: 'Text', visibleWhen: 'false', props: { content: '隐藏' } },
    ...Array.from({ length: 120 }, (_, i) => 'missing' + i),
  ] }) + '\n'
  act(() => root.render(<GenUI source={source} bare streaming />))
  expect(node.textContent).not.toContain('隐藏')
  expect(node.querySelectorAll('[data-gen-ui-pending]')).toHaveLength(12)
})

it('maps explicit spans to declared children when earlier cells are hidden or pending', () => {
  const source = [
    '{"id":"root","type":"Grid","props":{"columns":3,"spans":[1,2,3]},"children":["a","b","c"]}',
    '{"id":"a","type":"Metric","visibleWhen":"false"}',
    '{"id":"c","type":"Text","props":{"content":"末行"}}', '',
  ].join('\n')
  act(() => root.render(<GenUI bare source={source} streaming />))
  const spans = () => Array.from(node.querySelectorAll('[data-gen-ui-span]'), n => n.getAttribute('data-gen-ui-span'))
  expect(spans()).toEqual(['2', '3'])
  act(() => root.render(<GenUI bare source={source + '{"id":"b","type":"Metric","props":{"value":25}}'} />))
  expect(spans()).toEqual(['2', '3'])
  expect(node.querySelector('[data-gen-ui-span="2"]')!.textContent).toContain('25')
})

it('preserves the selected tab by id across reorder and renders nested content arrays', () => {
  const render = (order: string[]) => {
    const tabs = order.map(id => ({ id, title: id, content: [
      { type: 'Text', props: { content: '正文' + id } }, { type: 'Metric', props: { value: 0 } },
    ] }))
    act(() => root.render(<GenUI bare source={JSON.stringify({ type: 'Tabs', props: { tabs } })} />))
  }
  render(['a','b'])
  act(() => node.querySelectorAll<HTMLButtonElement>('[role=tab]')[1]!.click())
  render(['b','a'])
  expect(node.querySelector('[aria-selected=true]')?.textContent).toBe('b')
  expect(node.querySelector('[role=tabpanel]')?.textContent).toContain('正文b0')
})

it('draws a bounded, labelled metric trend with gaps and keeps bound data literal', () => {
  const render = (history: unknown[]) => {
    const source = JSON.stringify({ state: { history, value: 88 }, type: 'Metric',
      props: { label: '本周', value: 18, sparkline: '{{history}}' } })
    act(() => root.render(<GenUI bare source={source} />))
  }
  render([0, 5, '{{value}}', 2, 18])
  const plot = () => node.querySelector('svg[role=img]')
  expect(plot()?.getAttribute('aria-label')).toContain('本周')
  expect(plot()?.getAttribute('aria-label')).toContain('18')
  expect(plot()?.querySelectorAll('polyline')).toHaveLength(2)
  render([1, null])
  expect(plot()).toBeNull()
  render([1e308, -1e308, 0, 1e308])
  expect(plot()?.outerHTML).not.toMatch(/NaN|Infinity/)
  render(Array(130).fill(7))
  expect(plot()?.querySelector('polyline')?.getAttribute('points')?.split(' ')).toHaveLength(64)
})

it('keeps input state inside a nested accordion when stepping between inline panels', () => {
  const source = JSON.stringify({ type: 'Stepper', props: { steps: [
    { title: '设置', content: { type: 'Accordion', props: { items: [
      { id: 'a', title: '说明', content: '默认关闭' },
      { id: 'b', title: '偏好', defaultOpen: true, content: [
        '周末安排', { type: 'Switch', props: { id: 'enabled', label: '开启' } },
      ] },
    ] } } },
    { title: '预览', content: { type: 'Text', props: { content: "{{enabled ? '周末阅读' : '周末休息'}}" } } },
  ] } })
  act(() => root.render(<GenUI bare source={source} />))
  expect(node.textContent).toContain('周末安排')
  act(() => node.querySelector<HTMLButtonElement>('[role=switch]')!.click())
  act(() => node.querySelectorAll<HTMLButtonElement>('[role=tab]')[1]!.click())
  expect(node.textContent).toContain('周末阅读')
  act(() => node.querySelectorAll<HTMLButtonElement>('[role=tab]')[0]!.click())
  expect(node.querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('true')
})

it('falls back to a single track for invalid spans, without putting model input into CSS', () => {
  const source = JSON.stringify({ type: 'Grid', props: { columns: 4, spans: ['bad-class', 5, 3] },
    children: [1, 2, 3].map(value => ({ type: 'Metric', props: { label:'读数', value } })) })
  act(() => root.render(<GenUI bare source={source} />))
  expect(Array.from(node.querySelectorAll('[data-gen-ui-span]'), el => el.getAttribute('data-gen-ui-span'))).toEqual(['1','1','3'])
  expect(node.innerHTML).not.toContain('bad-class')
})

it('allows duplicate generated tab ids to be corrected without losing access to later panels', () => {
  const source = JSON.stringify({ type: 'Tabs', props: { id:'section', tabs: [
    { id: 'a', label: '第一项', content: '一' }, { id: 'a', label: '第二项', content: '二' },
  ] } })
  act(() => root.render(<GenUI bare source={source} />))
  act(() => node.querySelectorAll<HTMLButtonElement>('[role=tab]')[1]!.click())
  expect(node.querySelector('[role=tabpanel]')?.textContent).toBe('二')
})

it('opts into a full-width trend for a featured total and retains the default compact metric', () => {
  const render = (featured?: boolean) => {
    const source = JSON.stringify({ type: 'Metric', props: {
      label: '累计阅读', value: '87 页', hint: '周一至周四', featured, sparkline: [15, 39, 57, 87],
    } })
    act(() => root.render(<GenUI bare source={source} />))
  }
  render(true)
  const trend = () => node.querySelector('svg[role=img]')
  expect(trend()?.classList.contains('max-w-36')).toBe(false)
  expect(trend()?.getAttribute('aria-label')).toContain('87')
  expect(node.textContent).toContain('周一至周四')
  render()
  expect(trend()?.classList.contains('max-w-36')).toBe(true)
})

it('reports rejected, repaired and recovered snapshots without replaying identical diagnostics', () => {
  const report = vi.fn()
  const source = JSON.stringify({ id: 'plot', type: 'Chart', props: {
    chartType: 'doughnut', data: Array.from({ length: 501 }, (_, i) => ({ x: String(i), y: i })),
  } })
  const remove = { removeElements: ['plot'] }
  const envelope = { schemaVersion: 1, kind: 'gen-ui-patch', targetId: 'card' } as const
  const apply = (fixed: boolean) => act(() => root.render(<GenUI cardId="card" source={source} bare
    autoRepair onTruncation="reject" onDiagnostics={d => report(d)} patches={[
      { ...envelope, targetId: 'other', patch: remove },
      ...(!fixed ? [{ ...envelope, patch: remove }] : []),
      { ...envelope, patch: fixed
        ? { upsertElements: { plot: { type: 'Text', props: { content: '已更新' } } } }
        : { title: '调整' } },
    ]} />))
  apply(false)
  expect(report.mock.calls[0][0]).toMatchObject({
    cardId: 'card', closed: true, rejected: true, failed: false,
    truncations: [{ originalCount: 501 }], repairs: [{ after: 'donut' }],
    patchErrors: [{ index: 1, message: expect.any(String) }],
  })
  apply(false)
  expect(report).toHaveBeenCalledTimes(1)
  apply(true)
  expect(node.textContent).toContain('已更新')
  expect(report.mock.calls[1][0]).toMatchObject({ rejected: false, truncations: [], repairs: [], patchErrors: [] })
})

it('keeps the last good update when a patch fails and reports recovery as the stream closes', () => {
  const report = vi.fn()
  const source = JSON.stringify({ id: 'line', type: 'Text', props: { content: '原文' } }) + '\n'
  const render = (streaming: boolean, broken: boolean) => act(() => root.render(
    <GenUI cardId="text" source={source} bare streaming={streaming} onDiagnostics={report}
      patches={broken ? [
        { schemaVersion: 1, kind: 'gen-ui-patch', targetId: 'text', patch: { removeElements: ['line'] } },
        { schemaVersion: 1, kind: 'gen-ui-patch', targetId: 'text', patch: {
          upsertElements: { line: { type: 'Text', props: { content: '后续更新' } } },
        } },
      ] : []} />,
  ))
  render(true, true)
  expect(node.textContent).toContain('后续更新')
  expect(report).toHaveBeenLastCalledWith(expect.objectContaining({
    closed: false, patchErrors: [expect.objectContaining({ index: 0 })],
  }))
  render(false, false)
  expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ closed: true, patchErrors: [] }))
  expect(node.textContent).toContain('原文')
})

it('recovers choices across invalid input and rejection without leaking to another card', () => {
  const change = vi.fn()
  const input = (value = false) => JSON.stringify({ type: 'Switch', props: { id: 'ready', label: '继续', defaultValue: value } })
  const render = (source: string, cardId = 'a') => act(() => root.render(
    <GenUI cardId={cardId} source={source} onStateChange={change} onTruncation="reject" bare />,
  ))
  const toggle = () => node.querySelector<HTMLButtonElement>('[role=switch]')
  render(input())
  act(() => toggle()!.click())
  for (const broken of ['{', JSON.stringify({ type: 'Text', props: { content: 'x'.repeat(8001) } })]) {
    render(broken)
    expect(toggle()).toBeNull()
    render(input())
    expect(toggle()?.getAttribute('aria-checked')).toBe('true')
  }
  expect(change).toHaveBeenCalledTimes(1)
  render(input(), 'b')
  expect(toggle()?.getAttribute('aria-checked')).toBe('false')
  render('{', 'b')
  render(input(true), 'b')
  expect(toggle()?.getAttribute('aria-checked')).toBe('true')
})
