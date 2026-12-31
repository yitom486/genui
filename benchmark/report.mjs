import { readFileSync } from 'node:fs'
import { tasks } from './tasks.mjs'
import { score } from './score.mjs'

const inputs = process.argv.slice(2)
const limit = inputs[0]?.startsWith('--per-class=') ? Number(inputs.shift().split('=')[1]) : 30
const start = inputs[0]?.startsWith('--from=') ? Number(inputs.shift().split('=')[1]) : 1
if (!inputs.length || !Number.isSafeInteger(limit) || !Number.isSafeInteger(start) || start < 1 || start > limit || start > 30) {
  throw Error('Usage: node benchmark/report.mjs [--per-class=N] [--from=M] run.jsonl [...]')
}
const inRange = task => task.n >= start && task.n <= limit
const cases = tasks.filter(inRange)
for (const file of inputs) {
  const seen = new Set()
  let model, profile
  const rows = []
  for (const line of readFileSync(file, 'utf8').trim().split('\n')) {
    const row = JSON.parse(line)
    const task = tasks.find(t => t.id === row.id)
    if (!task || seen.has(row.id) || !row.model || typeof row.text !== 'string') throw Error('Invalid or duplicate case: ' + row.id)
    model ??= row.model
    profile ??= row.profile ?? 'default'
    if (model !== row.model || profile !== (row.profile ?? 'default')) throw Error('Mixed model outputs or prompts')
    seen.add(row.id)
    if (inRange(task)) rows.push({ ...row, ...score(task, row.text), kind: task.kind })
  }
  const summary = {}
  for (const kind of [...new Set(rows.map(r => r.kind)), 'all']) {
    const group = rows.filter(r => kind === 'all' || kind === r.kind)
    const totals = { runs: group.length }
    for (const key of ['parsed', 'valid', 'rendered', 'correct', 'recovered', 'final']) {
      totals[key] = group.filter(r => r[key]).length
    }
    for (const key of ['inputTokens', 'outputTokens', 'elapsedMs', 'firstParsedMs']) {
      const values = group.map(r => r[key]).filter(Number.isFinite)
      totals[key] = values.length ? Math.round(values.reduce((sum,v) => sum+v, 0) / values.length) : null
    }
    totals.capped = group.filter(r => r.stop === 'maxTokens').length
    totals.firstParsedSamples = group.filter(r => Number.isFinite(r.firstParsedMs)).length
    summary[kind] = totals
  }
  console.log(model, profile, rows.length + '/' + cases.length)
  console.table(summary)
  if (rows.length !== cases.length) process.exitCode = 1
}
