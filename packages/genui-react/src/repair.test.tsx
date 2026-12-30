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
