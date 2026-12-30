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

## 更新嵌套内容

在同一条 JSONL 流中再次发送相同元素 ID，会替换该元素。旧行中内嵌的子元素在失去所有引用时一起移除，独立发送过的子元素保留。需要在其他容器复用时，请为子元素指定稳定 ID 并通过字符串引用。某个嵌套子元素无法解析时，原有元素保持不变，具体位置见 `diagnostics`。

`createGenUiStreamParser()` 会复用已经完成的 JSONL 记录。调用 `update` 改写尚未完成的多行对象时，已提交的行无需重读。只有最终结果与预览完全相同时，`finish` 才可能复用上一个结果对象。请将返回值视为只读。
