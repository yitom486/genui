// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { GenUI } from './source.js'

const chart = { type: 'Chart', props: { chartType: 'doughnut', data: [{ name: '甲', n: 2 }, { name: '乙', n: 3 }] } }
const source = JSON.stringify({ id: 'chart', ...chart }) + '\n'

it('opts in on a closed document after applying patches and preserves raw parse results', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const report = vi.fn()
  try {
    const html = renderToStaticMarkup(<GenUI bare autoRepair source={source} />)
    expect(html).toContain('data-chart-type="donut"')
    const plot = () => host.querySelector('[data-chart-type]')?.getAttribute('data-chart-type')
    act(() => root.render(<GenUI bare source={source} />))
    expect(plot()).not.toBe('donut')
    act(() => root.render(<GenUI bare autoRepair streaming source={source} />))
    expect(plot()).not.toBe('donut')
    act(() => root.render(<GenUI bare autoRepair cardId="demo" onParseResult={report}
      source={'{"id":"chart","type":"Text","props":{"content":"旧"}}'}
      patches={[{ schemaVersion: 1, kind: 'gen-ui-patch', targetId: 'demo', patch: { upsertElements: { chart } } }]} />))
    expect(plot()).toBe('donut')
    expect(report.mock.lastCall?.[0].spec.elements.chart.type).toBe('Text')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})

it('only repairs a missing display brace on close and reports raw failure separately', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const raw = vi.fn()
  const diagnostics = vi.fn()
  const text = '{"type":"Metric","props":{"label":"订单","value":39}'
  try {
    act(() => root.render(<GenUI bare source={text} />))
    expect(host.textContent).not.toContain('39')
    act(() => root.render(<GenUI bare source={text} streaming autoRepair />))
    expect(host.textContent).not.toContain('39')
    act(() => root.render(<GenUI bare source={text} autoRepair onParseResult={raw} onDiagnostics={diagnostics} />))
    expect(host.textContent).toContain('39')
    expect(raw.mock.lastCall?.[0].failed).toBe(true)
    expect(diagnostics.mock.lastCall?.[0]).toMatchObject({
      failed: false, parseDiagnostics: [{ path: 'line:1' }], repairs: [{ after: '}' }],
    })
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})

it('displays the computed total, flags disagreement and refuses an unavailable aggregate', () => {
  const metric = { type: 'Metric', props: { label: '合计', value: 53, aggregate: { source: 'days', key: 'n', op: 'sum' } } }
  const format = (data: unknown) => JSON.stringify({ id: 'days', type: 'Chart', props: { data } }) + '\n' + JSON.stringify(metric)
  const html = renderToStaticMarkup(<GenUI bare source={format([{ n: 13 }, { n: 26 }])} />)
  expect(html).toContain('>39<')
  expect(html).toContain('与明细不一致')
  const unavailable = renderToStaticMarkup(<GenUI bare source={format([{ n: 13 }, {}])} />)
  expect(unavailable).not.toContain('>53<')
  expect(unavailable).toContain('无法汇总')
})

it('recalculates the metric from patched chart rows, including after a missing source is restored', () => {
  const source = '{"type":"Metric","props":{"label":"合计","aggregate":{"source":"plot","op":"sum","key":"n"}}}'
  const html = renderToStaticMarkup(<GenUI bare cardId="sales" source={source} patches={[{
    schemaVersion: 1, kind: 'gen-ui-patch', targetId: 'sales',
    patch: { upsertElements: { plot: { type: 'Chart', props: { data: [{ n: 8 }, { n: 2 }] } } } },
  }]} />)
  expect(html).toContain('>10<')
  expect(html).not.toContain('无法汇总')
})
