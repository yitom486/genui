# @yitom/genui-core

独立的 TypeScript 协议与运行时，零运行时依赖。适用于 Node、浏览器和 Worker。只需要解析、校验或计算时，安装这一个包即可。

```ts
import { parseGenUiStream, toInlinePresentGenUi } from '@yitom/genui-core'

const source = [
  '{"state":{"episodes":3},"computed":{"minutes":"episodes*24"}}',
  '{"type":"Text","props":{"content":"时长 {{minutes}} 分钟"}}',
].join('\n')
const parsed = parseGenUiStream(source, { closed: true })
const card = toInlinePresentGenUi('watch-time', parsed)
```

- `source` 是去掉 Markdown 围栏的完整 JSONL 正文。流式更新时传入截至当前的累计字符串并设置 `closed: false`，结束后设为 `true`。未形成有效卡片时检查 `parsed.failed` 和 `card`。
- `normalizeGenUiSpec` 校验组件树，`evaluateGenUiComputed` 求衍生值，`resolveGenUiValue` 解析模板。表达式不执行任意 JavaScript。
- `parseGenUiPatchEnvelope` 解析更新。调用者按 `targetId` 定位卡片，`applyPresentGenUiPatch` 返回带 `ok` 标记的结果。
- `createGenUiScopeStore` 创建隔离的内存状态。每个文档或会话使用独立实例。业务授权、工具执行与存储由宿主管理。

## 数据完整性（0.1.8）

每个 `state` 或组件 `props` 数组最多保留 500 个有效项。默认策略 `warn` 允许预览。输入 501 个数值时，`sum`、`count`、条件显隐和筛选只能使用保留下来的 500 项。要做全量统计，请在宿主先聚合，或在计算前拒绝截断。

```ts
import { parseGenUiStream } from '@yitom/genui-core'

const result = parseGenUiStream(source, { closed: true, onArrayTruncation: 'reject' })
for (const issue of result.diagnostics) {
  if (issue.code === 'ARRAY_TRUNCATED') {
    console.warn(issue.path, issue.originalCount, issue.retainedCount, issue.limit)
  }
}
// reject 模式下，发生截断时 result.spec 为 null。流结束后 failed 为 true。
```

- `createGenUiStreamParser(options)`、`normalizeGenUiSpec(raw, options)` 和 `buildGenUiPresentResult(args, options)` 支持相同策略。对更新操作，传给 `applyGenUiPatch(base, patch, options)` 或 `applyPresentGenUiPatch(base, patch, options)`。拒绝时保留原卡片，由宿主处理返回的 `diagnostics`。
- 默认模式下，流式结果从 `diagnostics` 读取，其他成功结果从 `warnings` 读取。归一化文档的 `spec.truncations` 记录仍有效的截断信息，`library.validate(spec)` 也会返回这些诊断。路径按拍平后的元素 ID 和规范字段名生成，例如 `elements.plot.props.data`。
- 持久化和回放时请保留整个 spec。使用 Patch 替换状态字段或组件会重新核对相应的数量。只有已保留的数据可供回放，补全时需要宿主重新提供数据。
- `onArrayTruncation` 只处理数组。要同时拒绝文本超过 8,000 个 UTF-16 码元（`TEXT_TRUNCATED`）或对象超过 200 个字段（`OBJECT_TRUNCATED`），改用 `onTruncation: 'reject'`。两项同时设置时，任一拒绝条件成立即拒绝。上限作用于 `state` 和组件 `props`，无法发现上游已丢失的记录。回放数量取自文档元数据，请勿用它替代源数据核对。

## 计算诊断（0.1.8）

```ts
import { evaluateGenUiComputedDetailed, evaluateGenUiExprDetailed } from '@yitom/genui-core'

const rate = evaluateGenUiExprDetailed('done / total', { done: 0, total: 0 })
if (!rate.ok) console.warn(rate.diagnostic.code) // DIVISION_BY_ZERO

const { scope, diagnostics } = evaluateGenUiComputedDetailed(
  { rate: 'done / total', remaining: 'total - done' }, { done: 0, total: 0 },
)
// scope.remaining 为 0，scope 中没有 rate。diagnostics[0].path 为 computed.rate。
```

- 详细求值区分合法的零、除零、缺失字段、循环依赖、数值或语法错误及未知函数。原有 `evaluateGenUiExpr` 和 `evaluateGenUiComputed` 保持兼容行为，包括除零回退为 0。
- 归一化时，超过 32 个有效派生字段，或去除首尾空白后超过 1,200 个 UTF-16 码元的 `computed` 公式或 `visibleWhen` 条件会产生 `EXPRESSION_LIMIT`。请拆分表达式。流式输入支持后续行更正派生字段。
- `library.validate(spec)` 会检查默认状态下的计算与条件。宿主另有共享状态时，请自行合并后调用详细求值，并将返回的 `scope` 传给 `library.validate(spec, scope)`。此时需一并处理求值返回的 `diagnostics`。

## 按任务生成与审阅（0.1.7）

宿主已知任务时可选择 `dashboard`、`comparison`、`form` 或 `guide`。`channel` 默认是 `inline`，用于带 `gen-ui` 围栏的 JSONL。`tool` 适用于 `present_gen_ui` 的扁平参数。前者去掉围栏后交给 `parseGenUiStream`，后者将 JSON 对象交给 `buildGenUiPresentResult`。

```ts
import {
  buildGenUiPrompt, createGenUiLibrary, genUiExample, parseGenUiStream, repairGenUiSpec,
} from '@yitom/genui-core'

const library = createGenUiLibrary({})
const prompt = buildGenUiPrompt({ intent: 'dashboard' })
const description = library.promptFor({ intent: 'form', channel: 'tool' })
const source = genUiExample({ intent: 'dashboard' }) // 本地样例，已去掉围栏
const { spec } = parseGenUiStream(source, { closed: true })
if (spec) {
  const { spec: display, repairs } = repairGenUiSpec(spec)
  const issues = library.validate(display)
  console.log(repairs.map(item => item.path), issues.map(item => item.path))
}
```

注册扩展组件时，`library.promptFor` 会保留自定义签名。跨多类任务可继续使用 `library.inlinePrompt` 和 `library.toolDescription`。提示词只指导模型选型，工具权限由宿主决定。

## 短提示和紧凑行（可选）

默认提示使用组件目录、标准对象行和 Markdown 围栏。已知任务可设置 `detail: 'brief'`，让模型按单个示例输出 JSONL 正文，省去内置目录和围栏。结构差异较大时，保留常规提示更合适。

```ts
import { buildGenUiPrompt, createGenUiStreamParser, genUiExample } from '@yitom/genui-core'

const options = { intent: 'form', format: 'compact', detail: 'brief' } as const
const systemPrompt = buildGenUiPrompt(options)
const parser = createGenUiStreamParser({ format: options.format })
const preview = parser.push(genUiExample(options) + '\n')
const final = parser.finish()
```

`format: 'compact'` 在保留标准对象的同时，额外接受每行一个 JSON 数组。组件以 `[类型, 属性对象, 元素ID?, 子元素ID数组?]` 表示。后两项可从尾部省略，传子项时必须先提供元素 ID。属性中的 `id` 仍是控件状态键。子项只写 ID，组件另起一行。元信息、状态、公式和删除指令仍使用标准对象。

```jsonl
{"meta":{"title":"每周阅读量"}}
["Stack",{},"plan",["daily","week"]]
["Slider",{"id":"pages","min":5,"max":60,"defaultValue":15,"step":5},"daily"]
["Metric",{"label":"每周","value":"{{pages * 5}} 页"},"week"]
```

`parseGenUiStream(source, { closed: true, format: 'compact' })` 也支持整段读取。紧凑行经过和标准对象相同的归一化、截断保护及校验。数组须在一行内写完。格式错误记录原始行号，其余有效行仍可预览。

两个选项可以独立使用，适用于 `buildGenUiPrompt`、`library.promptFor` 和 `genUiExample`。常规正文提示仍带围栏，宿主应先去除围栏再解析。工具通道保持原有的结构化参数，显式搭配紧凑行或短提示会抛出 RangeError。短提示并不限制可解析的组件，宿主仍需控制工具权限。

## 声明式查询与写入

`Button.props.actions` 支持 1 到 8 步，单次查询只需放一个步骤。每步可以是 `query`、`mutation` 或 `setState`。不要同时声明旧的 `action`。宿主可用 `buildGenUiActionsPrompt(tools)` 追加本次开放的工具名和动作格式，并自行说明每个工具的参数和返回结构。没有注册工具时该函数返回空字符串。

```ts
import {
  buildGenUiActionsPrompt, buildGenUiPrompt, prepareGenUiActions,
  type GenUiSpec, type GenUiState, type GenUiTools,
} from '@yitom/genui-core'

const tools: GenUiTools = {
  queries: { target: () => ({ pages: 240 }) },
  mutations: { save: ({ args }) => {
    if (!Number.isInteger(args.days) || Number(args.days) <= 0) throw Error()
    return { days: args.days } // 本地模拟回执
  } },
}
const prompt = [buildGenUiPrompt({ intent: 'form' }), buildGenUiActionsPrompt(tools)].join('\n')
const spec: GenUiSpec = {
  root: 'plan',
  elements: { plan: { type: 'Button', props: { label: '查询并保存计划', actions: [
    { type: 'query', toolName: 'target', resultKey: 'book' },
    { type: 'mutation', toolName: 'save', args: { days: '{{ceil(book.pages / pages)}}' }, resultKey: 'saved' },
    { type: 'setState', patch: { duration: '{{saved.days}}' } },
  ] } } },
}

async function onClick(state: GenUiState, signal: AbortSignal) {
  const plan = prepareGenUiActions(spec, 'plan', tools)
  if (!plan.ok) throw Error(plan.path + ' ' + plan.message)
  const outcome = await plan.run(state, signal)
  if (!outcome.ok) throw Error(outcome.message)
  return { ...state, ...outcome.patch }
}
// 传入 { pages: 20 } 时，duration 为 12。
```

- `library.validate(spec)` 给出静态诊断。`prepareGenUiActions` 额外检查工具注册、按钮和状态截断，生成参数快照，不触发工具。宿主在用户确认后才调用 `run`。执行时仍会检查每个工具是否可用。
- `args` 和 `patch` 是 JSON 对象，支持嵌套。绑定占用整个字符串，例如 `"{{book.id}}"`。按步骤重新计算派生字段，严格求值，缺字段或除零会中止。工具结果按字面数据处理。状态字段名使用英文字母或下划线开头，后接字母、数字或下划线。
- 每步参数、局部更新和需要保存的工具结果分别限制在 8 KiB 以内。指定 `resultKey` 时回调应返回 JSON 值。省略时忽略返回值。失败请抛错或拒绝 Promise，返回对象里的 `error` 只会被视为普通字段。
- `stepIndex` 从 0 开始。只在全链成功时提交返回的 `patch`。只有可公开给卡片、共享状态和后续工具的数据才适合放入结果。取消及失败不会回滚外部写入。

## 条件分支与查询缓存

动作可选 `when`。每一步都用最新的暂存结果重新计算，条件必须返回布尔值。为假时跳过该步及其参数求值。表达式缺字段、计算失败或返回非布尔值都会中止整条链。即使某步可能跳过，仍须提前注册对应的工具。

```json
{
  "type": "Button",
  "props": {
    "label": "有库存时预约",
    "actions": [
      { "type": "query", "toolName": "stock", "resultKey": "book" },
      { "type": "mutation", "when": "book.left > 0", "toolName": "reserve", "args": { "id": "{{book.id}}" } },
      { "type": "setState", "when": "book.left == 0", "patch": { "notice": "暂无余书" } }
    ]
  }
}
```

成功结果中，`skipped: 'all'` 表示没有执行任何步骤，`skipped: 'mutations'` 表示执行了其他步骤但跳过了全部写入。条件判断不会替代服务端的业务校验。

```ts
import { GenUiQueryCache, prepareGenUiDataSource } from '@yitom/genui-core'

const tools = {
  queries: { stock: async () => ({ id: 42, left: 3 }) },
  queryCache: new GenUiQueryCache(15_000, 32),
}
const plan = prepareGenUiDataSource({ toolName: 'stock', resultKey: 'book' }, tools, {}, 'library')
if (plan.ok) {
  const controller = new AbortController()
  const patch = await plan.load(controller.signal)
  console.log(patch.book)
}
```

- 缓存默认关闭。构造参数依次为有效期毫秒数和最大条目数，容量默认 32。按工具、处理函数、按钮或卡片标识、步骤位置和序列化参数区分请求。相同的并发读取共享请求，最后一位读取者退出时取消。每位读取者得到独立的 JSON 副本。
- 缓存适用于自动数据源及带 `resultKey` 的纯读取链中的查询。含写入的链总是重新查询，实际写入开始和结束时清空该实例的缓存，即使写入报错。调用 `queryCache.clear()` 也会取消未完成的读取。缓存只在实例内有效，不应跨用户共享。
- `prepareGenUiDataSource` 只查找 `queries`，返回的 `load(signal, true)` 跳过已有缓存值。回调中的 `buttonId` 是卡片标识，`stepIndex` 为 -1。Core 不启动定时器，自动刷新由 React 或其他宿主管理。

## 从明细计算指标

```jsonl
{"id":"orders","type":"Chart","props":{"chartType":"bar","xKey":"day","yKey":"n","data":[{"day":"D1","n":13},{"day":"D2","n":26}]}}
{"id":"total","type":"Metric","props":{"label":"订单合计","aggregate":{"source":"orders","op":"sum","key":"n"}}}
```

`aggregate.source` 指向同一文档的 Chart 或 Table 元素 ID。汇总读取完整的 `data` 或 `rows`，不受图表展示上限、表格筛选和分页影响。示例的 `resolveGenUiMetric(spec, 'total', scope)` 返回 `{ value: 39, diagnostics: [] }`。传入当前已求值的状态，明细可以绑定状态数组。静态数据行中的纯表达式会严格求值，宿主传入的行内容始终按数据处理。

- `sum`、`avg`、`min`、`max` 要求 `key` 指向有限数字列，`count` 统计行数。空数组求和或计数为 0，其他操作返回不可用。运算使用 JavaScript Number 精度。
- 超过 500 行、数组被截断、来源缺失或列值无效时，返回 `value: undefined` 和诊断，不使用候选值兜底。
- 建议省略 `value` 和 `valueFrom`。同时提供且解析出的值与汇总冲突时，以汇总为准，`library.validate(spec)` 也会报告冲突。框架只校验文档内的一致性，原始记录仍须由宿主核实。

## 修复闭合后的展示记录

末行多出一个右花括号时，只有删除后能完整解析为允许的展示组件才会修复。原始文本与修复位置均可留存。按钮、动作和状态行不参与此类修复。

在确认流结束后，可用 `repairGenUiSource(source)` 取得 `{ source, repairs }`，再对返回的源码调用 `parseGenUiStream`。只尝试为最后一行的 Text、Metric、Compare、Chart 或 Table 补齐或移除一个最外层右花括号。前面各行须为空或独立 JSON 对象，多行文档不恢复带显式 ID 的末行。不会补写属性值、数组、容器或工具操作。紧凑行使用 `repairGenUiSource(source, { format: 'compact' })`，仅尝试补最外层 `]` 或将末尾写反的 `]}` 改为 `}]`。记录包含行号、变更字符和原因。原始解析器行为不变。

仅对解析或归一化成功的完整文档调用 `repairGenUiSpec`。原对象保留，`repairs` 每项给出 `path`、`before`、`after` 和 `reason`。没有改动时复用原文档，再处理一遍不会追加修改。

- `Grid.columns` 显式写 `"auto"` 时才推算列数。图表和指标并排时，默认让图表占两列。已填写的 `spans` 保留，缺少子项时推迟处理。
- `Chart.chartType` 的 `column` 和 `doughnut` 分别转为 `bar` 和 `donut`。仅在静态数据中大小写匹配唯一时修正 `xKey`、`yKey`、`sizeKey` 和 `series[].key`。
- 表达式、状态、表单动作、未知组件及有歧义的列名原样保留。用 `library.validate` 查看剩余问题。只向日志写入必要信息，列名可能包含业务数据。

## 增量读取 JSONL（0.1.2）

```ts
import { createGenUiLibrary, createGenUiStreamParser } from '@yitom/genui-core'

const library = createGenUiLibrary({
  Duration: {
    description: '显示播放时长',
    props: { minutes: { type: 'number' }, label: { type: 'string', optional: true } },
  },
})
const parser = createGenUiStreamParser({ defaultTitle: '播放计划' })
parser.push('{"state":{"episodes":3},"computed":{"minutes":"episodes * 24"}}\n')
parser.push('{"type":"Duration","props":')
const result = parser.finish('{"minutes":"{{minutes}}"}}')
const diagnostics = [
  ...result.diagnostics,
  ...(result.spec ? library.validate(result.spec) : []),
]
```

每条流独占一个解析器。`push(chunk)` 只接收新到的文本。若宿主保存了累计正文，改用 `update(source)`，它也能处理撤回和重写。预览时只应用已换行且完整的记录。半行输入可能返回同一个结果对象，请将快照视为只读。

`finish(tail?)` 接收剩余的增量文本，将没有尾换行的末行纳入一次完整解析。传入完整正文时用 `update(source, { closed: true })`。新流开始前可调用 `reset()`。只有一份完整输入时继续使用 `parseGenUiStream(source, { closed: true })` 即可。

## 选择扩展组件

```ts
import { createGenUiLibrary, selectGenUiDefinitions } from '@yitom/genui-core'

const definitions = {
  Bookshelf: { description: '阅读书架', props: { books: { type: 'array' } } },
  StarRating: { description: '书单评分', props: {} },
} as const
export const library = createGenUiLibrary(selectGenUiDefinitions(definitions, ['Bookshelf']))
```

选择结果保留字段类型。未选中的扩展不会进入提示词，`library.validate` 会将其报告为未注册。未知名称和重复名称会在配置时抛错。空数组仅保留内置组件。宿主可为不同任务分别创建声明库，并将同一份选择传给 React。

## 声明扩展组件（0.1.2）

- 将 `library.inlinePrompt` 用于正文生成，或将 `library.toolDescription` 作为工具说明。两者都包含内置组件和已声明的扩展。扩展名不能与内置组件重名。
- `library.accepts(name, props)` 检查已求值的属性。`library.resolveProps(name, props, resolvedState)` 先解析声明字段顶层的模板，返回通过校验的字段或 `undefined`。单独的 `{{minutes}}` 保留数值类型，`{{minutes}} 分钟` 产生字符串。
- 字段支持 `string`、有限的 `number`、`boolean`、`array` 和 `object`，默认必填。数组和对象只检查外层类型，内部结构与业务范围由宿主校验。
- 流结束后使用 `library.validate(spec)` 检查未知组件、缺失的子节点和扩展属性。此时后续行才有机会补齐引用。默认按初始值和计算字段求值，也可通过第二个参数传入已求值的状态。内置组件也会返回下文列出的字段提示。

React 组件在 `@yitom/genui-react`。聊天命令及工具提示词由 `@yitom/contracts` 适配。


## 检查生成结果（0.1.5）

`parseGenUiStream` 负责解析和归一化。生成器省略标准字段时，`Chart` 接受 `rows` 和 `kind`，`Table` 接受 `data`。字符串系列 `"series":["pages"]` 会转换成 `"series":[{"key":"pages"}]`。显式的 `data`、`chartType` 和 `rows` 始终优先。

`createGenUiLibrary({}).validate(spec)` 可单独用于内置组件，在流结束后检查数据字段和联动配置。返回的 `path` 可定位到具体属性，`hint` 给出修正建议。例如 `elements.sales.props.series[0].key` 指向第一条系列的数据字段。数据尚未到达时不会据空行推断列名有误。

```ts
import { createGenUiLibrary, parseGenUiStream } from '@yitom/genui-core'

const library = createGenUiLibrary({})
const result = parseGenUiStream(source, { closed: true })
const issues = result.spec ? library.validate(result.spec) : []
```

该检查还会提示无效的 `selectionKey`、不可见的筛选列、无效的分页大小和颠倒的表单上下限。它不会修改输入。若只需修复一个元素，可沿用其 ID 重新发送完整元素。

## 面板内容与生成校验（0.1.6）

在 `Tabs.tabs`、`Accordion.items` 和 `Stepper.steps` 的每一项里，可以把内容写进 `content`。内嵌组件会经过和普通 `children` 相同的深度、元素数量和循环引用检查。文本数组里的字符串是正文，显式 `children` 里的字符串仍是元素 ID。Tabs 也接受 `title` 作为 `label` 的别名。

- 有外层 `children` 时以它为准。折叠项和步骤原有的纯文本说明仍可与子组件一起显示。
- 内嵌数组会展开为 `Stack`。缺少类型的对象会产生带位置的提示，后续内容仍保留在原面板。面板 ID 建议唯一且稳定。
- 流结束后调用 `library.validate(spec)`，可检查重复标识、面板和子项数量不符、网格列宽越界或指标缺少有效读数等问题。
- 使用 `removeElements` 或流式 `remove` 删除子项时，网格会同步移除其列宽。面板配置与子项一一对应时，同步移除对应面板。两者数量不匹配时会保留原有面板配置，避免误删。

## 更新嵌套内容

在同一条 JSONL 流中再次发送相同元素 ID，会替换该元素。旧行中内嵌的子元素在失去所有引用时一起移除，独立发送过的子元素保留。需要在其他容器复用时，请为子元素指定稳定 ID 并通过字符串引用。某个嵌套子元素无法解析时，原有元素保持不变，具体位置见 `diagnostics`。

`createGenUiStreamParser()` 会复用已经完成的 JSONL 记录。调用 `update` 改写尚未完成的多行对象时，已提交的行无需重读。只有最终结果与预览完全相同时，`finish` 才可能复用上一个结果对象。请将返回值视为只读。
