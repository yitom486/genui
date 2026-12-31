import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { buildGenUiPrompt, genUiExample } from '../packages/genui-core/dist/index.js'
import { tasks } from './tasks.mjs'
import { score } from './score.mjs'

// Keep an independent set of task values out of prompt tuning.
const [file, output, subset = 'pilot'] = process.argv.slice(2)
if (!file || !output || !['pilot', 'holdout'].includes(subset)) {
  throw Error('Usage: node benchmark/formats.mjs MODEL.gguf OUTPUT.jsonl [pilot|holdout]')
}
const indices = subset === 'pilot' ? [7, 8] : [9]
const cases = tasks.filter(t => t.kind === t.intent && indices.includes(t.n))
const formats = ['jsonl', 'compact']
const load = createRequire(resolve(process.env.GENUI_LLAMA_DIR || '.', 'package.json'))
const { getLlama, LlamaChatSession } = await import(pathToFileURL(load.resolve('node-llama-cpp')))
const llama = await getLlama({ gpu: false, build: 'never' })
try {
  const model = await llama.loadModel({ modelPath: resolve(file) })
  const tokens = text => model.tokenize(text).length
  const jobs = cases.flatMap((task, index) => (index % 2 ? [...formats].reverse() : formats).map(format => ({
    task, format, systemPrompt: buildGenUiPrompt({ intent: task.intent, detail: 'brief', format }),
  })))
  const saved = existsSync(output) ? readFileSync(output, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : []
  const key = (id, format) => id + '/' + format
  const pending = new Map(jobs.map(job => [key(job.task.id, job.format), job]))
  for (const row of saved) {
    const name = key(row.id, row.format)
    const job = pending.get(name)
    if (!job || row.model !== model.filename ||
      row.systemPrompt !== job.systemPrompt || row.prompt !== job.task.prompt || typeof row.text !== 'string') {
      throw Error('Duplicate or incompatible record. Use a new output file for a different run')
    }
    pending.delete(name)
  }
  if (pending.size) {
    const ctx = await model.createContext({ contextSize: 4096, threads: 5 })
    const sequence = ctx.getSequence()
    for (const { task, format, systemPrompt } of pending.values()) {
      const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt })
      const result = await session.promptWithMeta(task.prompt, { temperature: 0, seed: 42, maxTokens: 256 })
      session.dispose({ disposeSequence: false })
      const row = {
        model: model.filename, id: task.id, format, systemPrompt, prompt: task.prompt,
        text: result.responseText, stop: result.stopReason,
      }
      appendFileSync(output, JSON.stringify(row) + '\n')
      saved.push(row)
      console.log(row.id, format, tokens(row.text), row.stop)
    }
  }

  const intents = [...new Set(cases.map(t => t.intent))]
  console.table(intents.map(intent => {
    const full = { intent }
    const brief = { intent, detail: 'brief' }
    const compact = { ...brief, format: 'compact' }
    return {
      intent, fullPrompt: tokens(buildGenUiPrompt(full)), briefPrompt: tokens(buildGenUiPrompt(brief)),
      compactPrompt: tokens(buildGenUiPrompt(compact)), example: tokens(genUiExample(brief)),
      compactExample: tokens(genUiExample(compact)),
    }
  }))
  console.table(formats.map(format => {
    const total = { format, runs: 0, tuples: 0, parsed: 0, rendered: 0, correct: 0, final: 0, input: 0, output: 0, capped: 0 }
    for (const row of saved) {
      if (row.format !== format) continue
      const result = score(cases.find(task => task.id === row.id), row.text, { format })
      for (const key of ['parsed', 'rendered', 'correct', 'final']) total[key] += Number(result[key])
      total.runs++
      if (/^\s*\[\s*"/m.test(row.text)) total.tuples++
      total.input += tokens(row.systemPrompt) + tokens(row.prompt)
      total.output += tokens(row.text)
      total.capped += Number(row.stop === 'maxTokens')
    }
    return total
  }))
} finally {
  await llama.dispose()
}
