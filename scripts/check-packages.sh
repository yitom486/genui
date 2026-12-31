#!/usr/bin/env bash
set -euo pipefail
sdk=$PWD
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for name in genui-core genui-react; do
  (cd "packages/$name" && npm pack --ignore-scripts --silent --pack-destination "$tmp")
done
cd "$tmp"
printf '{"type":"module","private":true}\n' > package.json
npm install --ignore-scripts --no-audit --no-fund ./yitom-genui-*.tgz react@19.2.8 react-dom@19.2.8
cat > input.css <<CSS
@import "$sdk/node_modules/tailwindcss/index.css" source(none);
@import "@yitom/genui-react/theme.css";
CSS
"$sdk/node_modules/.bin/tailwindcss" -i input.css -o output.css
grep -Fq '.text-foreground' output.css
grep -Fq 'color: var(--foreground)' output.css
grep -Fq 'background-color: var(--card)' output.css

node --input-type=module <<'JS'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildGenUiPrompt, genUiExample, repairGenUiSpec, selectGenUiDefinitions, createGenUiLibrary, createGenUiStreamParser, parseGenUiStream, GEN_UI_BUILTIN_TYPES } from '@yitom/genui-core'
import { createGenUiCatalog, createLazyGenUiCatalog, GenUI, GenUiTheme, DEFAULT_GEN_UI_CATALOG } from '@yitom/genui-react'
const source = '{"state":{"episodes":3},"computed":{"minutes":"episodes*24"}}\n{"type":"Text","props":{"content":"{{minutes}} minutes"}}'
assert.ok(parseGenUiStream(source, { closed: true }).spec)
assert.match(renderToStaticMarkup(createElement(GenUI, { source })), /72 minutes/)
const partial = JSON.stringify({ type: 'Chart', props: { data: Array(600).fill({ x: 'A', y: 1 }) } })
assert.match(renderToStaticMarkup(createElement(GenUI, { source: partial })), /原始输入 600 条/)
assert.match(renderToStaticMarkup(createElement(GenUI, { source: partial, onArrayTruncation: 'reject' })), /已停止展示/)
const invalid = JSON.stringify({ type: 'Metric', computed: { rate: '1/0' }, props: { label: '比率', value: '{{rate}}' } })
assert.match(renderToStaticMarkup(createElement(GenUI, { source: invalid, strictComputed: true })), /除数/)
assert.deepEqual(Object.keys(DEFAULT_GEN_UI_CATALOG).sort(), [...GEN_UI_BUILTIN_TYPES].sort())
assert.ok(import.meta.resolve('@yitom/genui-react/styles.css'))

const library = createGenUiLibrary({
  Duration: { description: '播放时长', props: { minutes: { type: 'number' } } },
})
const selected = createGenUiLibrary(selectGenUiDefinitions({
  ...library.definitions,
  Unused: { description: '未选中', props: {} },
}, ['Duration']))
assert.doesNotMatch(selected.inlinePrompt, /Unused\(/)
let imports = 0
const lazy = createLazyGenUiCatalog(selected, {
  Duration: async () => {
    imports++
    return { default: () => null }
  },
})
assert.deepEqual(Object.keys(lazy.catalog), ['Duration'])
assert.equal(imports, 0)
await Promise.all([lazy.preload('Duration'), lazy.preload('Duration')])
assert.equal(imports, 1)
await assert.rejects(lazy.preload('Unused'), /Unregistered/)
const parser = createGenUiStreamParser()
const head = '{"state":{"episodes":3},"computed":{"minutes":"episodes * 24"}}\n'
const last = '{"type":"Duration","props":{"minutes":"{{minutes}}"}}'
assert.equal(parser.push(head).appliedLines, 1)
const result = parser.finish(last)
assert.ok(result.spec)
assert.deepEqual(library.validate(result.spec), [])
assert.match(library.inlinePrompt, /Duration\(\{ minutes: number \}\)/)
const catalog = createGenUiCatalog(library, {
  Duration: ({ props }) => createElement('strong', null, props.minutes.toFixed(1) + ' min'),
})
const html = renderToStaticMarkup(createElement(GenUI, { source: head + last, catalog }))
assert.match(html, /<strong>72\.0 min<\/strong>/)

const table = [
  { state: { query: 'tea', items: [{ name: 'Tea', pct: 50 }, { name: 'Water', pct: 5 }] } },
  { type: 'Table', props: { rows: '{{items}}', search: '{{query}}', columns: ['name', { key: 'pct', format: 'progress' }] } },
].map(row => JSON.stringify(row)).join('\n')
const filtered = renderToStaticMarkup(createElement(GenUI, { source: table, bare: true }))
assert.match(filtered, /Tea/)
assert.match(filtered, /50%/)
assert.doesNotMatch(filtered, /Water/)

const linked = [
  { state: { chosen: 0 } },
  { type: 'Chart', props: { kind: 'heatmap', xKey: 'group', selectionKey: 'chosen',
    series: ['amount'], rows: [{ group: 0, amount: 8 }, { group: 1, amount: 12 }] } },
  { type: 'Table', props: { filter: { group: '{{chosen}}' },
    data: [{ group: 0, title: 'Included' }, { group: 1, title: 'Excluded' }] } },
].map(row => JSON.stringify(row)).join('\n')
const document = parseGenUiStream(linked, { closed: true })
assert.ok(document.spec)
assert.deepEqual(library.validate(document.spec), [])
const linkedHtml = renderToStaticMarkup(createElement(GenUI, { source: linked, bare: true }))
assert.match(linkedHtml, /data-chart-type="heatmap"/)
assert.match(linkedHtml, /aria-valuenow="1"/)
assert.match(linkedHtml, /Included/)
assert.doesNotMatch(linkedHtml, /Excluded/)

const dashboard = JSON.stringify({
  type: 'Grid', props: { columns: 3, spans: [2, 1] }, children: [
    { type: 'Tabs', props: { tabs: [{ label: 'History', content: { type: 'Text', props: { content: 'Monthly series' } } }] } },
    { type: 'Metric', props: { label: 'Sum', value: 9, sparkline: [2, 5, 9] } },
  ],
})
const rendered = renderToStaticMarkup(createElement(GenUI, { source: dashboard, bare: true }))
assert.match(rendered, /data-gen-ui-span="2"/)
assert.match(rendered, /Monthly series/)
assert.match(rendered, /<polyline /)

assert.match(import.meta.resolve('@yitom/genui-react/theme.css'), /theme\.css$/)
for (const intent of ['form', 'guide', 'comparison', 'dashboard']) {
  const source = genUiExample({ intent })
  assert.ok(buildGenUiPrompt({ intent }).includes(source))
  const spec = parseGenUiStream(source, { closed: true }).spec
  assert.ok(spec)
  assert.equal(repairGenUiSpec(spec).spec, spec)
  const html = renderToStaticMarkup(createElement(GenUiTheme, { palette: 'indigo', mode: 'dark' },
    createElement(GenUI, { source, bare: true, autoRepair: true })))
  assert.match(html, /data-gen-ui-theme="indigo"/)
  assert.ok(html.includes(({ form: '75 页', guide: '摘录', comparison: '100 页', dashboard: '87 页' })[intent]))
}
const corrected = renderToStaticMarkup(createElement(GenUI, {
  bare: true, autoRepair: true,
  source: JSON.stringify({ type: 'Chart', props: { chartType: 'doughnut', data: [{ name: 'A', n: 4 }] } }),
}))
assert.match(corrected, /data-chart-type="donut"/)

for (const name of ['chat','chat-core','chat-ui','contracts','chat-session']) {
  assert.throws(() => import.meta.resolve('@yitom/' + name), {code: 'ERR_MODULE_NOT_FOUND'})
}
JS
