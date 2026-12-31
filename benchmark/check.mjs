import assert from 'node:assert/strict'
import { tasks } from './tasks.mjs'
import { score } from './score.mjs'

function reference(t) {
  const { kind, key, a, b, label, x, y, titles, scope } = t
  const metric = value => ({ type: 'Metric', props: { label: label + '合计', value } })
  const chart = { type: 'Chart', props: {
    chartType: kind === 'dashboard' ? 'bar' : t.type, xKey: 'day', yKey: 'value',
    data: [{ day: x, value: a }, { day: y, value: b }],
  } }
  switch (kind) {
    case 'dashboard': return { type: 'Stack', children: [chart, metric(a+b)] }
    case 'comparison': return { type: 'Compare', props: {
      leftLabel: 'A', rightLabel: 'B', items: [{ aspect: label, left: a, right: b }],
    } }
    case 'form': return { type: 'Stack', children: [
      { type: 'Slider', props: { id: key, min: 1, max: 100, step: 1, defaultValue: a } },
      metric('{{' + key + '*' + b + '}}'),
    ] }
    case 'guide': return { type: 'Stepper', props: { steps: titles.map(title => ({ title, content: '执行 ' + title + ' ' + a })) } }
    case 'shared': return { sharedScope: scope, ...metric('{{' + key + '*' + a + '}}') }
    case 'tool': return { type: 'Button', props: { label: '查询', action: 'callTool', toolName: 'lookup', toolArgs: { id: a } } }
    case 'recovery': return chart
  }
}

assert.equal(new Set(tasks.map(t => t.id)).size, 150)
for (const task of tasks) {
  const example = reference(task)
  assert.equal(score(task, JSON.stringify(example)).correct, true, task.id)
  assert.equal(score(task, 'bad json\n' + JSON.stringify(example)).final, false, task.id)
  assert.equal(score(task, '{"type":"Text","props":{"content":"unrelated"}}').final, false, task.id)
  if (task.kind === 'dashboard') {
    const chart = { id: 'plot', ...example.children[0] }
    const props = { label: task.label + '合计', aggregate: { source: 'plot', op: 'sum', key: 'value' } }
    const source = () => JSON.stringify(chart) + '\n' + JSON.stringify({ type: 'Metric', props })
    assert.equal(score(task, source()).correct, true, 'derived total')
    const tuple = () => JSON.stringify(['Chart', chart.props, 'plot']) + '\n' + JSON.stringify(['Metric', props])
    assert.equal(score(task, tuple()).parsed, false, 'compact requires opt-in')
    assert.equal(score(task, tuple(), { format: 'compact' }).correct, true, 'compact derived total')
    props.value = task.a + task.b + 1
    assert.equal(score(task, source()).correct, false, 'conflicting declared total')
    assert.equal(score(task, tuple(), { format: 'compact' }).correct, false, 'compact conflicting total')
    delete props.value
    chart.props.data[0].value++
    assert.equal(score(task, source()).correct, false, 'wrong source rows')
    chart.props.data[0].value--
  }
  if (task.kind === 'comparison') {
    const result = score(task, JSON.stringify(example).slice(0, -1))
    assert.equal(result.parsed, false, 'raw parse still fails')
    assert.equal(result.recovered, true, 'missing outer brace')
    assert.equal(result.final, true)
  }
  if (task.kind === 'tool') {
    assert.equal(score(task, JSON.stringify(example).slice(0, -1)).final, false, 'no action recovery')
  }
  if (task.kind === 'dashboard') {
    const other = { type: 'Metric', props: { label: task.label + '合计', value: 0 } }
    example.children.unshift(other)
    assert.equal(score(task, JSON.stringify(example)).final, false, 'conflicting totals')
    other.visibleWhen = 'false'
    assert.equal(score(task, JSON.stringify(example)).correct, true, 'hidden metric')
    example.children.shift()
    example.children[1].props.value++
    assert.equal(score(task, JSON.stringify(example)).final, false, 'incorrect sum')
  }
  if (task.kind === 'comparison') {
    example.props.items[0].left = [task.a]
    assert.equal(score(task, JSON.stringify(example)).correct, false, 'non-scalar comparison')
  }
  if (task.kind === 'guide') {
    example.props.steps[2].content += '0'
    assert.equal(score(task, JSON.stringify(example)).correct, false, 'wrong record number')
  }
  if (task.kind === 'shared') {
    example.props.value = '{{(' + task.key + ' || 1) * ' + task.a + '}}'
    assert.equal(score(task, JSON.stringify(example)).correct, false, 'zero quantity')
    example.props.value = task.a * 2
    assert.equal(score(task, JSON.stringify(example)).correct, false, 'static shared value')
  }
  if (task.kind === 'tool') {
    const wrong = { ...example, props: { ...example.props, toolArgs: { id: task.a + 1 } } }
    const buttons = { type: 'Stack', children: [wrong, example] }
    assert.equal(score(task, JSON.stringify(buttons)).final, false, 'conflicting tool calls')
    example.props.toolArgs.extra = true
    assert.equal(score(task, JSON.stringify(example)).final, false, 'unexpected tool argument')
  }
  if (task.kind === 'form') {
    example.children[1].props.value = '{{min(' + task.key + ', 99) * ' + task.b + '}}'
    assert.equal(score(task, JSON.stringify(example)).correct, false, 'wrong total at maximum')
    example.children[1].props.value = task.a * task.b
    assert.equal(score(task, JSON.stringify(example)).correct, false, 'static total')
  }
  if (task.kind === 'recovery') {
    example.props.yKey = 'Value'
    assert.equal(score(task, JSON.stringify(example)).recovered, true, task.id)
  }
}
console.log('150 reference tasks and negative controls passed')
