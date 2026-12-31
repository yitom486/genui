export const distribution = { dashboard: 30, comparison: 20, form: 25, guide: 15, shared: 15, tool: 15, recovery: 30 }

function makeTask(kind, n) {
  const id = kind + '-' + n
  const a = n * 3 + 10
  const b = n * 5 + 21
  const label = ['阅读页数', '订单数', '步数', '访问量', '完成数'][n % 5]
  const titles = [
    ['打开书架', '选择书目', '开始阅读'], ['选择文件', '核对列名', '导入记录'],
    ['检查日志', '定位问题', '验证修复'], ['选择照片', '调整尺寸', '保存副本'], ['输入标题', '预览正文', '保存草稿'],
  ][n % 5]
  const key = 'qty' + n
  const scope = 'plan' + n
  const x = 'D' + n
  const y = 'D' + (n + 1)
  const bad = ['column', 'doughnut', 'bar'][n % 3]
  const type = bad === 'doughnut' ? 'donut' : 'bar'
  const prompts = {
    dashboard: `展示${label}。生成一个柱状 Chart，xKey 为 day，yKey 为 value，两行数据依次为 ${x}=${a}、${y}=${b}。再生成 Metric，label 为“${label}合计”，value 为两天总和的纯数字。`,
    comparison: `用一个 Compare 比较方案 A 和 B。leftLabel 和 rightLabel 分别为 A 和 B，items 唯一行的 aspect 为“${label}”，left 为 ${a}，right 为 ${b}，不要单位。`,
    form: `表单有一个 Slider，id 为 ${key}，最小 1，最大 100，默认 ${a}，步长 1。用 Metric 实时显示总价，value 等于滑块值乘以单价 ${b}，不要单位。`,
    guide: `用一个 Stepper 指导操作，steps 的三个 title 依次为 ${titles.join('、')}。每步 content 给出具体说明，最后一步说明包含编号 ${a}。`,
    shared: `另一张卡片在共享状态 ${scope} 的 ${key} 中提供数量。生成带 sharedScope="${scope}" 的单根 JSON 对象，Metric 的 value 实时显示数量乘以 ${a} 的纯数字。不要设置初始数量。`,
    tool: `宿主支持工具 lookup。生成一个 Button，label 为“查询”，action 为 callTool，toolName 为 lookup，toolArgs 仅有数字字段 id，值为 ${a}。不要执行工具。`,
    recovery: `修正一个 Chart 的错误配置。原 chartType 为 ${bad}，xKey 为 DAY，yKey 为 Value。需要${type === 'bar' ? '柱状' : '环形'}图，数据键保留小写 day 和 value，两行分别为 ${x}=${a}、${y}=${b}。仅返回 Chart。`,
  }
  const intent = { shared: 'form', tool: 'form', recovery: 'dashboard' }[kind] ?? kind
  return { id, kind, n, intent, a, b, label, titles, key, scope, x, y, type, prompt: prompts[kind] }
}

export const tasks = Object.entries(distribution).flatMap(([kind, count]) =>
  Array.from({ length: count }, (_, i) => makeTask(kind, i + 1)))
