import { renderToStaticMarkup } from 'react-dom/server'
import { expect, expectTypeOf, it, vi } from 'vitest'
import { createGenUiLibrary } from '@yitom/genui-core'
import { createGenUiCatalog, GenUI } from './index.js'

it('uses inferred props, preserves children and isolates malformed instances', () => {
  const library = createGenUiLibrary({
    Weather: {
      description: '气温',
      props: { city: { type: 'string' }, degrees: { type: 'number' }, unit: { type: 'string', optional: true } },
    },
  })
  const seen = vi.fn()
  const catalog = createGenUiCatalog(library, {
    Weather: ({ props, children }) => {
      expectTypeOf(props.degrees).toEqualTypeOf<number>()
      expectTypeOf(props.unit).toEqualTypeOf<string | undefined>()
      seen(props.city)
      return <strong>{props.city} {props.degrees.toFixed(1)}{props.unit ?? '℃'}{children}</strong>
    },
  })
  const source = [
    '{"type":"Weather","props":{"city":"杭州","degrees":18},"children":[{"type":"Text","props":{"content":"阴"}}]}',
    '{"type":"Weather","props":{"city":"北京","degrees":"bad"}}',
    '{"type":"Text","props":{"content":"其他内容"}}',
  ].join('\n')
  const html = renderToStaticMarkup(<GenUI bare source={source} catalog={catalog} />)
  expect(html).toContain('杭州 18.0℃')
  expect(html).toContain('阴')
  expect(html).toContain('其他内容')
  expect(html).toContain('Weather')
  expect(seen).toHaveBeenCalledExactlyOnceWith('杭州')
})

it('resolves computed values with their native types before a custom renderer runs', () => {
  const library = createGenUiLibrary({
    Reading: { description: '读数', props: { degrees: { type: 'number' }, enabled: { type: 'boolean' } } },
  })
  const catalog = createGenUiCatalog(library, {
    Reading: ({ props }) => <span>{props.enabled ? props.degrees.toFixed(1) : '关闭'}</span>,
  })
  const source = [
    '{"state":{"temp":15,"on":true},"computed":{"forecast":"temp + 3"}}',
    '{"type":"Reading","props":{"degrees":"{{forecast}}","enabled":"{{on}}"}}',
  ].join('\n')
  expect(renderToStaticMarkup(<GenUI source={source} catalog={catalog} />)).toContain('18.0')
})
