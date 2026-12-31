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
