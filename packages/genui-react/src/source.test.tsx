// @vitest-environment happy-dom
import { act, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { GenUI } from './source.js'
import type { GenUiCatalog } from './gen-ui/gen-ui-types.js'

it('reports committed previews only and skips rendering unchanged partial chunks', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const reports = vi.fn()
  const renderSpy = vi.fn()
  const catalog: GenUiCatalog = {
    City: ({ props }) => {
      renderSpy()
      return <strong>{String(props.name)}</strong>
    },
  }
  const line = '{"type":"City","props":{"name":"杭州"}}\n'
  function render(source: string, streaming = true, cardId = 'a') {
    act(() => root.render(<StrictMode>
      <GenUI bare {...{ cardId, catalog, source, streaming }}
        onParseResult={result => reports(result)} />
    </StrictMode>))
  }
  try {
    render(line)
    expect(host.textContent).toContain('杭州')
    expect(reports).toHaveBeenCalledOnce()
    const renders = renderSpy.mock.calls.length
    render(line + '{"type":"Ci')
    expect(reports).toHaveBeenCalledOnce()
    expect(renderSpy).toHaveBeenCalledTimes(renders)
    render(line + 'bad line\n{"type":"City","props":{"name":"重庆"}}')
    expect(reports.mock.lastCall?.[0].diagnostics[0].path).toBe('line:2')
    expect(host.textContent).not.toContain('重庆')
    render(line + 'bad line\n{"type":"City","props":{"name":"重庆"}}', false)
    expect(host.textContent).toContain('重庆')
    expect(host.querySelector('[inert]')).toBeNull()
    render(line.replace('杭州', '北京'), true, 'b')
    expect(host.textContent).toBe('北京')
    expect(reports.mock.lastCall?.[0].diagnostics).toEqual([])
    render('invalid', false, 'b')
    expect(reports.mock.lastCall?.[0].failed).toBe(true)
    expect(host.querySelector('[role="status"]')).not.toBeNull()
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})

it('does not repaint a committed preview for empty patch lists while typing the next record', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const render = vi.fn(() => <span>稳定</span>)
  const catalog = { Item: render }
  const show = (tail: string) => act(() => root.render(
    <GenUI bare cardId="stable" streaming patches={[]} catalog={catalog} source={'{"type":"Item"}\n' + tail} />,
  ))
  try {
    show('')
    const calls = render.mock.calls.length
    show('{"')
    show('{"type":"')
    expect(render).toHaveBeenCalledTimes(calls)
    expect(host.textContent).toBe('稳定')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
