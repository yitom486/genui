import { items, pair } from './cases.mjs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { existsSync, readFileSync, appendFileSync, mkdirSync } from 'node:fs'
const root = resolve('dist/eval')
const load = createRequire(resolve(root, 'package.json'))
const { getLlama, LlamaChatSession } = await import(pathToFileURL(load.resolve('node-llama-cpp')).href)
const out = resolve(root, 'paired-run')
mkdirSync(out, { recursive: true })
if (process.argv.length !== 5) throw Error('Expected paths to qwen3b.gguf, qwen.gguf, smol.gguf')
const llama = await getLlama({ gpu: false, build: 'never' })
try {
  for (const file of process.argv.slice(2)) {
    const model = await llama.loadModel({ modelPath: resolve(file) })
    const ctx = await model.createContext({ threads: 5, contextSize: 4096 })
    const sequence = ctx.getSequence()
    const output = resolve(out, file.split('/').pop() + '.jsonl')
    const done = new Set(
      (existsSync(output) ? readFileSync(output, 'utf8') : '')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((s) => {
          let r = JSON.parse(s)
          return r.id + r.mode
        }),
    )
    for (const [i, t] of items.entries()) {
      for (const mode of i % 2 ? ['open', 'gen'] : ['gen', 'open']) {
        if (done.has(t.id + mode)) continue
        const { systemPrompt, prompt } = pair(t, mode)
        const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt })
        let firstTextMs = null
        const start = performance.now()
        const result = await session.promptWithMeta(prompt, {
          temperature: 0,
          seed: 42,
          maxTokens: 256,
          onTextChunk() {
            firstTextMs ??= Math.round(performance.now() - start)
          },
        })
        const ms = Math.round(performance.now() - start)
        const text = result.responseText
        const row = {
          model: model.filename,
          id: t.id,
          mode,
          text,
          stop: result.stopReason,
          ms,
          firstTextMs,
          input: model.tokenize(systemPrompt).length + model.tokenize(prompt).length,
          output: model.tokenize(text).length,
        }
        appendFileSync(output, JSON.stringify(row) + '\n')
        console.log(row.model, row.id, mode, ms, row.output, row.stop)
        session.dispose({ disposeSequence: false })
      }
    }
    await ctx.dispose()
    await model.dispose()
  }
} finally {
  await llama.dispose()
}
