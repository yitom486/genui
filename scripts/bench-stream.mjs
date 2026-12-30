import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { parseGenUiStream, createGenUiStreamParser } from '../packages/genui-core/dist/index.js'

const lines = Array.from({ length: 200 }, (_, i) => JSON.stringify({
  id: 't' + i, type: 'Text', props: { content: '演示正文 ' + i },
}) + '\n')
const inputs = lines.map((_, i) => lines.slice(0, i + 1).join(''))

function measure(parse, count) {
  const start = performance.now()
  let result
  for (let i = 0; i < count; i++) result = parse(inputs[i])
  const elapsed = performance.now() - start
  assert.deepEqual(result, parseGenUiStream(inputs[count - 1]))
  return elapsed
}

function median(values) {
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
}

const rows = []
for (const count of [50, 100, 200]) {
  const full = []
  const incremental = []
  for (let trial = -2; trial < 7; trial++) {
    const parser = createGenUiStreamParser()
    const methods = [[parseGenUiStream, full], [parser.update, incremental]]
    if (trial % 2) methods.reverse()
    for (const [parse, samples] of methods) {
      const time = measure(parse, count)
      if (trial >= 0) samples.push(time)
    }
  }
  const before = median(full)
  const after = median(incremental)
  rows.push({ count, fullMs: before.toFixed(2), incrementalMs: after.toFixed(2), speedup: (before / after).toFixed(2) })
}
console.log('Cumulative JSONL parsing only. Median of 7 runs after 2 warmups. One update per line.')
console.table(rows)
