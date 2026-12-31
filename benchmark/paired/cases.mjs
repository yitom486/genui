import { tasks } from '../tasks.mjs'
import { compactPrompt } from '../compact.mjs'
const chart = 'Chart("bar","day","value",[{day:"X",value:2},{day:"Y",value:3}])'
const samples = {
  dashboard: chart + ',Metric("件数合计",5)',
  comparison: 'Compare("A","B",[{aspect:"重量",left:2,right:3}])',
  form: 'Slider($amount,1,100,1),Metric("总价",$amount * 3)',
  shared: 'Metric("总价",$amount * 3)',
  guide:
    'Stepper([{title:"准备",content:"准备画笔"},{title:"作画",content:"画一只猫"},{title:"归档",content:"将画作归档为编号 7"}])',
  tool: 'Button("查看","callTool","detail",{id:2})',
  recovery: chart,
}
export function example(kind, mode) {
  if (mode === 'gen') return compactPrompt(kind).split('示例：\n')[1]
  return (
    (kind === 'form' ? '$amount = 2\n' : '') +
    'root = Panel([' +
    samples[kind] +
    ']' +
    (kind === 'shared' ? ', "demo"' : '') +
    ')'
  )
}
export function pair(t, mode) {
  const systemPrompt =
    '只输出 ' +
    (mode === 'gen' ? 'GenUI JSONL，每行一个组件' : 'OpenUI Lang，使用位置参数') +
    '。保留示例的结构，替换成用户指定的字段和数据。不要解释。示例：\n' +
    example(t.kind, mode)
  const prompt =
    t.kind === 'shared'
      ? '另一张卡片在共享作用域 ' +
        t.scope +
        ' 的 ' +
        t.key +
        ' 中提供数量。声明该作用域，用 Metric 实时显示数量乘以 ' +
        t.a +
        ' 的纯数字。不要设置初始数量。'
      : t.kind === 'form'
        ? t.prompt.replace('id 为', '绑定变量为')
        : t.prompt
  return { systemPrompt, prompt }
}
export const items = tasks.filter((t) => t.n === 4 || t.n === 5)
