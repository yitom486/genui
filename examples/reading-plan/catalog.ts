import { GEN_UI_BUILTIN_CATALOG_META, type GenUiBuiltinType } from '@yitom/genui-core'

const options = [{ value: 'morning', label: '清晨' }, { value: 'night', label: '睡前' }]
const days = [{ day: '周一', pages: 24 }, { day: '周二', pages: 38 }, { day: '周三', pages: 32 }]
const title = '每周读书会'
const text = (content: string) => ({ type: 'Text', props: { content } })
type Guide = [string, string, Record<string, unknown>, ReturnType<typeof text>[]?]
const guides = {
  Stack: ['线性布局', '按 children 顺序排列。改为 horizontal 并开启 wrap 试试窄屏换行。', { direction: 'vertical', gap: 'sm' }, [text('第一章'), text('第二章')]],
  Grid: ['网格布局', '用 columns 调整列数，spans 按子项顺序指定跨列宽度。', { columns: 2 }, [text('经典文学'), text('自然科学')]],
  Card: ['内容卡片', '点击标题展开 detail。defaultOpen 控制首次展开状态。', { title, eyebrow: '本周活动', detail: '周六下午两点，二楼阅览室。' }, [text('一起讨论最近读过的一本书。')]],
  Tabs: ['标签页', '选择标签切换内容。复杂面板可用 children 按顺序对应 tabs。', { id: 'tab', tabs: [{ id: 'now', label: '在读', content: '小王子' }, { id: 'next', label: '想读', content: '海底两万里' }] }],
  Accordion: ['折叠面板', '点击标题展开内容。multiple 为 true 时允许同时展开多项。', { multiple: true, items: [{ title: '时间', content: '每周六' }, { title: '地点', content: '图书馆' }] }],
  Stepper: ['步骤导航', '按步骤查看任务，defaultStep 可设置初始步骤。', { id: 'step', steps: [{ title: '选书', content: '打开书架' }, { title: '阅读', content: '阅读第一章' }] }],
  Separator: ['分隔线', '在相邻内容间标记分组，删除 label 可隐藏文字。', { label: '延伸阅读' }],
  Text: ['文本', 'content 支持双花括号表达式。variant 选择标题、正文或注释。', { content: '本周共阅读 {{24 + 38 + 32}} 页', variant: 'title' }],
  Badge: ['标签', '用 tone 区分状态，同时写清状态名称。', { label: '已完成', tone: 'success' }],
  Callout: ['提示信息', 'title 给出结论，content 说明需要采取的操作。', { title: '借阅即将到期', content: '请在周五前归还或续借。', tone: 'warning' }],
  Progress: ['进度', 'value 是已完成量，max 是目标值，可改为状态绑定。', { label: '阅读目标', value: 94, max: 120 }],
  Metric: ['指标', 'value 可绑定计算结果。aggregate 可对 Chart 或 Table 的明细求和、计数、求平均或取极值。示例见数据看板。', { label: '本周阅读', value: '94 页', sparkline: [14, 20, 16, 24, 38, 32], featured: true }],
  KeyValue: ['键值列表', 'key 用于标识，label 用于展示。可调整 columns。', { items: [{ key: 'total', label: '藏书', value: '24 本' }, { key: 'done', label: '已读', value: '17 本' }] }],
  FlipCard: ['翻面卡', '点击卡片查看背面的答案，再次点击回到问题。', { front: '每周读 60 页，三周共读多少页？', back: '180 页' }],
  Math: ['公式', '使用 LaTeX 表达式，JSON 中的反斜线需要转义。', { content: '24 + 38 + 32 = 94', display: true }],
  Compare: ['方案对比', '每一行使用同一比较维度，左右两侧保持单位一致。', { leftLabel: '精读', rightLabel: '泛读', items: [{ aspect: '每日页数', left: '10 页', right: '30 页' }] }],
  Matrix: ['决策矩阵', '使用四个 quadrants 分组，配合坐标轴说明分类依据。', { xAxis: '紧迫度', yAxis: '价值', quadrants: ['安排', '优先', '搁置', '委托'].map((name, i) => ({ title: name, items: [['整理书单'], ['读完本章'], ['更换封面'], ['预约场地']][i] })) }],
  Table: ['数据表格', '点击列标题排序，翻页查看剩余数据。列 key 对应 rows 中的字段。', { columns: [{ key: 'day', label: '日期' }, { key: 'pages', label: '页数' }], rows: days, sortable: true, pageSize: 2 }],
  Chart: ['图表', '横轴取 day，纵轴取 pages。将 bar 改为 line 或 area 对比走势。', { chartType: 'bar', xKey: 'day', yKey: 'pages', data: days }],
  Diagram: ['流程图', '宿主通过 renderMermaid 接入图形渲染。此处保留可复制的 Mermaid 源码。', { code: 'flowchart LR\n A[选书] --> B[阅读] --> C[复盘]' }],
  Timeline: ['时间线', '按时间顺序提供 items。修改 status 观察当前节点。', { items: [{ title: '选书', time: '周一', status: 'done' }, { title: '讨论', time: '周六', status: 'active' }] }],
  Tree: ['层级树', '展开目录，选择条目后查看状态中的选中值。', { id: 'chapter', items: [{ id: 'a', label: '第一章', children: [{ id: 'a1', label: '第一节' }] }] }],
  CodeBlock: ['代码片段', 'language 标记语言，code 仅供展示。', { language: 'ts', code: 'const weeklyPages = 24 + 38 + 32' }],
  Select: ['下拉选择', '选择阅读时间。label 展示给用户，value 写入状态。', { id: 'time', label: '阅读时间', options }],
  Segmented: ['分段选择', '在少量互斥选项之间切换，defaultValue 对应选项 value。', { id: 'period', label: '阅读时段', options, defaultValue: 'morning' }],
  Switch: ['开关', '点击切换布尔值，可在 computed 和 visibleWhen 中使用。', { id: 'weekend', label: '周末阅读', defaultValue: true }],
  Slider: ['滑块', '拖动滑块改变数值。注意 min、max 和 step 的单位。', { id: 'pages', label: '每天阅读', min: 5, max: 60, step: 5, defaultValue: 20, unit: '页' }],
  Input: ['文本输入', '输入文字查看状态。配合提交按钮触发长度与必填校验。', { id: 'note', label: '一句话书评', placeholder: '写下你的想法', required: true, minLength: 2 }],
  Checklist: ['勾选清单', '勾选已读章节，查看完成度和选择结果。', { id: 'chapters', label: '本周计划', showProgress: true, items: [{ id: 'a', label: '序章' }, { id: 'b', label: '第一章' }] }],
  Quiz: ['测验', '选择答案后在本地判分。答案和解析会发送到客户端。', { id: 'quiz', questions: [{ id: 'q', type: 'single', prompt: '一周七天，每天读两页，共读多少页？', options: [{ label: '14 页', value: 'a' }, { label: '12 页', value: 'b' }], answer: 'a', explanation: '7 × 2 = 14' }] }],
  Button: ['操作按钮', '点击提交查看本地回执。实际工具调用需要宿主显式接入。', { label: '保存计划', action: 'submit' }],
  ActionChips: ['快捷操作', '点击追问查看本地回执。使用 stateKey 可切换本地状态。', { items: [{ label: '再推荐一本', prompt: '推荐同类书籍' }, { label: '查看书评', prompt: '列出要点' }] }],
  SvgVisual: ['矢量图', '仅允许受支持的 SVG 元素。推荐用主题变量适配深色模式。', { title: '阅读进度', svg: "<svg viewBox='0 0 240 80'><rect x='20' y='30' width='200' height='20' rx='10' fill='var(--muted)'/><rect x='20' y='30' width='140' height='20' rx='10' fill='var(--primary)'/></svg>" }],
} satisfies Record<GenUiBuiltinType, Guide>

export const entries = Object.entries(guides).map(([type, guide]) => {
  const [label, description, props, children] = guide
  const meta = GEN_UI_BUILTIN_CATALOG_META.find(item => item.type === type)
  if (!meta) throw new Error('Missing catalog metadata ' + type)
  return { ...meta, label, description, source: JSON.stringify({ type, props, children }) }
})
