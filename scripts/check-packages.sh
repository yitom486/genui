#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for name in genui-core genui-react; do
  (cd "packages/$name" && npm pack --ignore-scripts --silent --pack-destination "$tmp")
done
cd "$tmp"
printf '{"type":"module","private":true}\n' > package.json
npm install --ignore-scripts --no-audit --no-fund ./yitom-genui-*.tgz react@19.2.8 react-dom@19.2.8
node --input-type=module <<'JS'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { parseGenUiStream, GEN_UI_BUILTIN_TYPES } from '@yitom/genui-core'
import { GenUI, DEFAULT_GEN_UI_CATALOG } from '@yitom/genui-react'
const source = '{"state":{"episodes":3},"computed":{"minutes":"episodes*24"}}\n{"type":"Text","props":{"content":"{{minutes}} minutes"}}'
assert.ok(parseGenUiStream(source, { closed: true }).spec)
assert.match(renderToStaticMarkup(createElement(GenUI, { source })), /72 minutes/)
assert.deepEqual(Object.keys(DEFAULT_GEN_UI_CATALOG).sort(), [...GEN_UI_BUILTIN_TYPES].sort())
assert.ok(import.meta.resolve('@yitom/genui-react/styles.css'))
for (const name of ['chat','chat-core','chat-ui','contracts','chat-session']) {
  assert.throws(() => import.meta.resolve('@yitom/' + name), {code: 'ERR_MODULE_NOT_FOUND'})
}
JS
