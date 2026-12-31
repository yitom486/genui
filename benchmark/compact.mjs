// Restricted to seven known task shapes. No case values are interpolated.
const chart = { type: 'Chart', props: {
  chartType: 'bar', xKey: 'day', yKey: 'value', data: [{ day: 'X', value: 2 }, { day: 'Y', value: 3 }],
} }
const examples = {
  dashboard: [chart, { type: 'Metric', props: { label: '件数合计', value: 5 } }],
  comparison: [{ type: 'Compare', props: {
    leftLabel: 'A', rightLabel: 'B', items: [{ aspect: '重量', left: 2, right: 3 }],
  } }],
  form: [
    { type: 'Slider', props: { id: 'amount', min: 1, max: 100, defaultValue: 2, step: 1 } },
    { type: 'Metric', props: { label: '总价', value: '{{amount * 3}}' } },
  ],
  guide: [{ type: 'Stepper', props: { steps: [
    { title: '准备', content: '准备画笔' }, { title: '作画', content: '画一只猫' }, { title: '归档', content: '将画作归档为编号 7' },
  ] } }],
  shared: [{ sharedScope: 'demo', type: 'Metric', props: { label: '总价', value: '{{amount * 3}}' } }],
  tool: [{ type: 'Button', props: { label: '查看', action: 'callTool', toolName: 'detail', toolArgs: { id: 2 } } }],
  recovery: [chart],
}

export function compactPrompt(kind) {
  return '只输出 GenUI JSONL，每行一个组件。保留示例的结构，替换成用户指定的字段和数据。不要解释。示例：\n' +
    examples[kind].map(row => JSON.stringify(row)).join('\n')
}
