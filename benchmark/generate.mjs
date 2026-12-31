import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { buildGenUiPrompt, createGenUiStreamParser } from '../packages/genui-core/dist/index.js'
import { tasks } from './tasks.mjs'
import { compactPrompt } from './compact.mjs'

const [modelFile, output, perClass = '30', profile = 'default'] = process.argv.slice(2)
if (!modelFile || !output || !/^[1-9]\d*$/.test(perClass) || !['default', 'compact'].includes(profile)) {
  throw Error('Usage: node benchmark/generate.mjs MODEL.gguf run.jsonl [perClass] [default|compact]')
}
const load = createRequire(resolve(process.env.GENUI_LLAMA_DIR || '.', 'package.json'))
const { getLlama, LlamaChatSession } = await import(pathToFileURL(load.resolve('node-llama-cpp')))
const llama = await getLlama({ gpu: false, build: 'never' })
try {
  const model = await llama.loadModel({ modelPath: resolve(modelFile) })
  const context = await model.createContext({ contextSize: 4096, threads: 5 })
  const sequence = context.getSequence()
  const completed = new Set()
  if (existsSync(output)) {
    for (const line of readFileSync(output, 'utf8').trim().split('\n').filter(Boolean)) {
      const row = JSON.parse(line)
      if (row.model !== model.filename || (row.profile ?? 'default') !== profile) throw Error('Use a separate output per model and profile')
      completed.add(row.id)
    }
  }
  for (const item of tasks) {
    if (completed.has(item.id) || item.n > Number(perClass)) continue
    const systemPrompt = profile === 'compact' ? compactPrompt(item.kind) : buildGenUiPrompt({ intent: item.intent })
    const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt })
    const parser = createGenUiStreamParser()
    const before = sequence.tokenMeter.getState()
    let firstParsedMs = null
    const start = performance.now()
    const result = await session.promptWithMeta(item.prompt, {
      temperature: 0, seed: 42, maxTokens: 256,
      onTextChunk(chunk) {
        if (firstParsedMs === null && parser.push(chunk).spec) firstParsedMs = Math.round(performance.now() - start)
      },
    })
    const elapsedMs = Math.round(performance.now() - start)
    const after = sequence.tokenMeter.getState()
    const row = {
      model: model.filename, profile, id: item.id, text: result.responseText,
      stop: result.stopReason, elapsedMs, firstParsedMs,
      inputTokens: after.usedInputTokens - before.usedInputTokens,
      outputTokens: after.usedOutputTokens - before.usedOutputTokens,
    }
    appendFileSync(output, JSON.stringify(row) + '\n')
    console.log(item.id, elapsedMs, row.outputTokens, row.stop)
    session.dispose({ disposeSequence: false })
  }
} finally {
  await llama.dispose()
}
