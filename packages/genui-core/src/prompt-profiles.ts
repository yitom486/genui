import type { GenUiBuiltinType, GenUiElement, GenUiSpec } from './gen-ui.js'

interface Profile {
  types: GenUiBuiltinType[]
  guidance: string
  example: GenUiSpec & { title: string }
}

const profiles = {
  dashboard: {
    types: ['Grid', 'Metric', 'Progress', 'Chart', 'Table', 'Segmented', 'Tabs'],
    guidance: '先列关键数值，再给趋势和明细。2–4 个同级指标用等列 Grid，主图配一个指标可用 columns=3、spans=[2,1]。主指标设 featured=true，sparkline 与指标使用同一口径。时间趋势选 line，分类比较选 bar，长标签选 horizontalBar。xKey 和 series[].key 必须与数据列同名。只有提供数据时才绘图。保留原始行、键名和大小写。统计指标用 aggregate 引用明细，除 count 外须写 key，省略 value 和 valueFrom，不要手算。',
    example: {
      title: '本周阅读', root: 'layout', elements: {
        layout: { type: 'Grid', props: { columns: 3, spans: [2, 1] }, children: ['days', 'total'] },
        days: { type: 'Chart', props: {
          title: '每日阅读', chartType: 'bar', xKey: 'day', unit: '页', series: [{ key: 'pages', label: '页数' }],
          data: [{ day: '周一', pages: 15 }, { day: '周二', pages: 24 }, { day: '周三', pages: 18 }, { day: '周四', pages: 30 }],
        } },
        total: { type: 'Metric', props: { label: '本周累计', unit: ' 页', aggregate: { source: 'days', op: 'sum', key: 'pages' }, featured: true } },
      },
    },
  },
  comparison: {
    types: ['Compare', 'Matrix', 'Table', 'KeyValue', 'Badge', 'Callout'],
    guidance: '两种方案用 Compare，按同一维度逐行对照。多种方案共用字段时用 Table，按两条轴分类时用 Matrix。长文本纵向排列，缺少的值标为未知。',
    example: {
      title: '两种阅读计划', root: 'plans', elements: {
        plans: { type: 'Compare', props: {
          leftLabel: '工作日读', rightLabel: '每天读',
          items: [{ aspect: '每天页数', left: '20 页', right: '15 页' }, { aspect: '每周合计', left: '100 页', right: '105 页' }],
        } },
      },
    },
  },
  form: {
    types: ['Input', 'Select', 'Switch', 'Slider', 'Segmented', 'Checklist', 'Button', 'Metric'],
    guidance: '单列放置控件，每项使用唯一 id 和清晰的 label。短选项用 Segmented，范围用 Slider，开关用 Switch，自由文本用 Input。用 {{表达式}} 引用控件值，先预览结果。只有宿主明确支持时才提供提交操作。',
    example: {
      title: '每周阅读目标', root: 'layout', elements: {
        layout: { type: 'Stack', children: ['slider', 'switch', 'goal'] },
        slider: { type: 'Slider', props: { id: 'pages', label: '每天阅读', min: 5, max: 60, step: 5, defaultValue: 15, unit: ' 页' } },
        switch: { type: 'Switch', props: { id: 'weekends', label: '周末也读书', defaultValue: false } },
        goal: { type: 'Metric', props: { label: '每周合计', value: '{{pages * (weekends ? 7 : 5)}} 页' } },
      },
    },
  },
  guide: {
    types: ['Stepper', 'Accordion', 'Timeline', 'Checklist', 'Callout', 'CodeBlock', 'Quiz'],
    guidance: '顺序操作用 Stepper，每步只给一个动作和完成条件。按时间回顾用 Timeline，独立问题用 Accordion。每个面板按顺序对应一个 children 节点，或直接写 content，避免同时使用。',
    example: {
      title: '写一张读书卡', root: 'steps', elements: {
        steps: { type: 'Stepper', props: { steps: [
          { id: 'read', title: '摘录' }, { id: 'write', title: '复述' }, { id: 'apply', title: '应用' },
        ] }, children: ['read', 'write', 'apply'] },
        read: { type: 'Text', props: { content: '从刚读完的一章里选出一句话，记下页码。' } },
        write: { type: 'Text', props: { content: '合上书，用自己的话写下这句话的含义。' } },
        apply: { type: 'Text', props: { content: '写一个能用上这个观点的生活场景。' } },
      },
    },
  },
} satisfies Record<string, Profile>

export type GenUiStreamFormat = 'jsonl' | 'compact'

type ExampleRow = GenUiElement & { id?: string }

// Small models can copy one complete task shape without a component catalogue.
const briefExamples: Record<keyof typeof profiles, ExampleRow[]> = {
  dashboard: [
    { id: 'plot', type: 'Chart', props: {
      chartType: 'bar', xKey: 'day', yKey: 'value', data: [{ day: 'X', value: 2 }, { day: 'Y', value: 3 }],
    } },
    { type: 'Metric', props: { label: '件数合计', aggregate: { source: 'plot', op: 'sum', key: 'value' } } },
  ],
  comparison: [{ type: 'Compare', props: {
    leftLabel: 'A', rightLabel: 'B', items: [{ aspect: '重量', left: 2, right: 3 }],
  } }],
  form: [
    { type: 'Slider', props: { id: 'amount', min: 1, max: 100, defaultValue: 2, step: 1 } },
    { type: 'Metric', props: { label: '总价', value: '{{amount * 3}}' } },
  ],
  guide: [{ type: 'Stepper', props: { steps: [
    { title: '准备', content: '准备画笔' }, { title: '作画', content: '画一只猫' }, { title: '归档', content: '保存作品' },
  ] } }],
}

function serializeRow(row: ExampleRow, format?: GenUiStreamFormat) {
  if (format !== 'compact') return JSON.stringify(row)
  const tuple: unknown[] = [row.type, row.props ?? {}]
  if (row.id) tuple.push(row.id)
  if (row.children) tuple.push(row.children)
  return JSON.stringify(tuple)
}

export interface GenUiPromptOptions {
  /** Brief prompts return a raw JSONL body for a known task. */
  detail?: 'full' | 'brief'
  format?: GenUiStreamFormat
  intent: keyof typeof profiles
  channel?: 'inline' | 'tool'
}

export function promptProfile({ intent, channel = 'inline', detail = 'full', format = 'jsonl' }: GenUiPromptOptions): Profile {
  if (!Object.hasOwn(profiles, intent)) throw new RangeError('Unknown GenUI intent')
  if (channel !== 'inline' && channel !== 'tool') throw new RangeError('Unknown GenUI channel')
  if (format !== 'jsonl' && format !== 'compact') throw new RangeError('Unknown GenUI format')
  if (detail !== 'full' && detail !== 'brief') throw new RangeError('Unknown GenUI prompt detail')
  if (channel === 'tool' && (format === 'compact' || detail === 'brief')) {
    throw new RangeError('Compact rows and brief prompts require the inline channel')
  }
  return profiles[intent]
}

/** Same document as JSONL (without the fence) or as present_gen_ui arguments. */
export function genUiExample(options: GenUiPromptOptions): string {
  const doc = promptProfile(options).example
  if (options.channel === 'tool') return JSON.stringify(doc)
  if (options.detail === 'brief') {
    return briefExamples[options.intent].map(row => serializeRow(row, options.format)).join('\n')
  }
  return [
    JSON.stringify({ meta: { title: doc.title } }),
    ...Object.entries(doc.elements).map(([id, element]) => serializeRow({ id, ...element }, options.format)),
  ].join('\n')
}
