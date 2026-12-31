import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { parseGenUiStream } from '../packages/genui-core/dist/index.js'

const modelFile = process.argv[2]
if (!modelFile) throw Error('Usage: node benchmark/series.mjs MODEL.gguf | --reference')
const systemPrompt = '请只输出 GenUI JSONL。每行是一个完整组件，不加代码围栏。每行格式为 {"id":"t1","type":"Text","props":{"content":"记录1"}}。'
const prompt = '依次生成 50 个 Text 组件，从 t1 到 t50，内容依次为记录1到记录50。每个编号出现一次，不能省略。'
const expected = Array.from({ length: 50 }, (_, i) => ({
  id: 't' + (i + 1), type: 'Text', props: { content: '记录' + (i + 1) },
}))

async function generate(onTextChunk) {
  if (modelFile === '--reference') {
    for (const item of expected) onTextChunk(JSON.stringify(item) + '\n')
    return 'reference'
  }
  const session = new LlamaChatSession({ contextSequence: context.getSequence(), systemPrompt })
  const response = await session.promptWithMeta(prompt, {
    temperature: 0, seed: 42, maxTokens: 2800, onTextChunk,
  })
  return response.stopReason
}

const executablePath = process.env.CHROME_BIN || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined)
const browser = await chromium.launch({ executablePath, chromiumSandbox: !process.env.CI })
let llama, LlamaChatSession, context
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', route => route.abort())
  await page.setContent('<main></main>')
  const content = execFileSync('bun', ['build', 'benchmark/preview.mjs', '--target=browser', '--format=iife', '--production', '--minify'], {
    encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
  })
  await page.addScriptTag({ content })
  if (modelFile !== '--reference') {
    const load = createRequire(resolve(process.env.GENUI_LLAMA_DIR || '.', 'package.json'))
    const lib = await import(pathToFileURL(load.resolve('node-llama-cpp')))
    LlamaChatSession = lib.LlamaChatSession
    llama = await lib.getLlama({ gpu: false, build: 'never' })
    const model = await llama.loadModel({ modelPath: resolve(modelFile) })
    context = await model.createContext({ contextSize: 4096, threads: 5 })
  }

  let text = ''
  let pending = Promise.resolve()
  let firstVisibleMs = null
  const start = performance.now()
  const elapsed = () => Math.round(performance.now() - start)
  function enqueue(streaming) {
    const source = text.replace(/^\s*```(?:gen-ui|jsonl?)?\s*\n/i, '').replace(/\n```\s*$/, '')
    pending = pending.then(async () => {
      const visible = await page.evaluate(async args => {
        window.preview(args)
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const fields = document.querySelector('[data-gen-ui-fields]')
        return Boolean(fields?.getClientRects().length && fields.innerText.trim())
      }, [source, streaming])
      if (visible) firstVisibleMs ??= elapsed()
    })
    return source
  }
  const stop = await generate(chunk => {
    text += chunk
    if (chunk.includes('\n')) enqueue(true)
  })
  const generationMs = elapsed()
  const source = enqueue(false)
  await pending
  const { spec, diagnostics } = parseGenUiStream(source, { closed: true, onTruncation: 'reject' })
  const lines = source.trim().split('\n')
  const correct = expected.filter((item, index) => {
    const node = spec?.elements[item.id]
    try {
      return JSON.parse(lines[index]).id === item.id && node?.type === item.type && node.props?.content === item.props.content
    } catch { return false }
  }).length
  const components = Object.values(spec?.elements ?? {}).filter(el => el.type === 'Text').length
  const result = { lines: lines.length, components, correct, expected: 50, stop, generationMs, firstVisibleMs, errors, diagnostics }
  if (modelFile === '--reference') {
    const fields = page.locator('[data-gen-ui-fields]')
    await fields.getByText('记录50', { exact: true }).waitFor()
    assert.deepEqual((await fields.innerText()).match(/记录\d+/g), expected.map(item => item.props.content))
    assert.equal(correct, 50)
    assert.notEqual(firstVisibleMs, null)
    assert.deepEqual(diagnostics, [])
    console.log('50 reference components rendered in order')
  } else {
    console.log(JSON.stringify({ ...result, text }))
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await llama?.dispose()
}
