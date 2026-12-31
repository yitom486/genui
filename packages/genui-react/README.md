# @yitom/genui-react

独立渲染 GenUI。需要 React 和 React DOM 19.2，无需聊天 SDK、ACP、Electron 或模型服务。

```bash
bun add @yitom/genui-react react react-dom
```

在 Tailwind CSS v4 入口引入扫描规则，并配置 shadcn 语义色（foreground、muted、card、border、primary 等）。使用公式时另行引入 KaTeX 样式。

```css
@import "tailwindcss";
@import "@yitom/genui-react/styles.css";
```

```tsx
import { GenUI } from '@yitom/genui-react'

const source = [
  '{"state":{"episodes":3},"computed":{"minutes":"episodes*24"}}',
  '{"type":"Text","props":{"content":"时长 {{minutes}} 分钟"}}',
  '{"type":"Button","props":{"label":"确认","action":"submit"}}',
].join('\n')

export function WatchTime() {
  return <GenUI cardId="watch-time" source={source}
    onSubmit={({ state }) => { console.log(state.episodes) }} />
}
```

| 入口 | 使用方式 |
|---|---|
| `GenUI` | `source` 接收去掉围栏的累计 JSONL。传 `streaming` 时仅预览完整行，结束后置为 false 恢复交互。使用稳定的 `cardId` 接收匹配的 `patches`。 |
| `GenUiCard` | 已经有解析后的 `PresentGenUi` 时直接传 `result`。可通过 `catalog` 扩展内置组件。 |
| `GenUiScopeProvider` | 包裹同一文档中的卡片。首行元数据指定相同的 `sharedScope` 即可共享同名字段。不同文档使用不同 Provider。 |
| `onStateChange` / `initialState` | 宿主持久化并恢复用户输入。 |
| `onCallTool` | 宿主校验 `toolName`、参数和调用权限后执行工具，返回 `{ statePatch }` 更新状态。默认不执行工具。 |
| `onSubmit` | 接收 `result`、`state`、`fieldLabels` 和可选的 `extraPayload`、`buttonLabel`，宿主决定后续动作。 |

同一张卡片在流式更新和重新渲染时应保持 `cardId` 不变。复用同一位置展示另一张卡片时，请传入新的 `cardId`。切换后，新卡片可以独立提交，已卸载卡片的工具返回值也不会再写入共享状态。宿主已发出的请求仍可能在后台执行。

## 按需加载扩展组件

在组件外创建目录，传入由 Core 建立的声明库。每个已选扩展都需要一个加载函数，返回默认导出为对应渲染器的模块。可以通过 `GenUiRenderers<typeof library.definitions>['Bookshelf']` 定义渲染器类型。

```tsx
import { createLazyGenUiCatalog, GenUI } from '@yitom/genui-react'
import { library } from './definitions' // 只选 Bookshelf

const { catalog, preload } = createLazyGenUiCatalog(library, {
  Bookshelf: () => import('./bookshelf'),
})

export function Reading({ source }: { source: string }) {
  return <GenUI source={source} catalog={catalog} />
}
```

当组件可见并通过声明字段校验时，React 才会请求模块。首个请求完成前会显示局部加载提示。需要提前加载时调用 `await preload('Bookshelf')`。预加载和渲染共享请求，预加载失败可以重试。若渲染时导入失败，错误边界只替换该组件。React.lazy 会记住失败结果，重试渲染需要重新创建目录。

动态导入路径由宿主固定配置。启用打包器的代码分割后，浏览器可按需下载扩展。默认内置组件的加载方式保持不变。参见 [BeUI 示例](https://github.com/yitom486/genui/tree/main/integrations/beui)。

## 扩展组件和接收诊断（0.1.2）

同时安装版本匹配的 `@yitom/genui-core` 和 `@yitom/genui-react`。在组件外创建声明和目录，避免刷新时重新创建渲染器。

```tsx
import { createGenUiLibrary } from '@yitom/genui-core'
import { createGenUiCatalog, GenUI } from '@yitom/genui-react'

const library = createGenUiLibrary({
  Duration: {
    description: '显示播放时长',
    props: { minutes: { type: 'number' }, label: { type: 'string', optional: true } },
  },
})
const catalog = createGenUiCatalog(library, {
  Duration: ({ props }) => (
    <strong>{props.label ?? '时长'} {props.minutes.toFixed(1)} 分钟</strong>
  ),
})

export function Preview({ source, streaming }: { source: string, streaming: boolean }) {
  return <GenUI cardId="watch" source={source} streaming={streaming} catalog={catalog}
    onParseResult={({ diagnostics, spec }) => {
      const issues = !streaming && spec ? library.validate(spec) : []
      for (const issue of [...diagnostics, ...issues]) console.warn(issue.path, issue.message)
    }} />
}
```

可以用下面两行作为 `source`。第一行设置状态，第二行把计算结果交给 `Duration`。结束时设 `streaming={false}` 即可看到 72.0 分钟。

```jsonl
{"state":{"episodes":3},"computed":{"minutes":"episodes * 24"}}
{"type":"Duration","props":{"minutes":"{{minutes}}"}}
```

扩展渲染器只收到声明过的属性。必填字段缺失或类型不符时，当前组件显示提示，子节点和其他组件仍可显示。动态表达式会随交互重新求值。已有项目也可直接传普通 `catalog`。

`GenUI` 和 `GenUiSource` 在客户端提交新解析结果后调用 `onParseResult`。它提供应用宿主补丁前的只读快照，包含 `appliedLines`、`elementCount`、`diagnostics`、`spec` 和 `failed`。尚未形成新记录的分片不会重复上报相同快照。用户交互请监听 `onStateChange`，服务端渲染请直接调用 Core。

要检查 Patch 和自动修复后的状态，可在这两个入口使用 `onDiagnostics`。首次提交和诊断变化时会收到 `GenUiSourceDiagnostics`，恢复正常也会通知。回调中可按 `cardId` 替换上次记录。

```tsx
<GenUI cardId="sales" source={source} patches={patches} autoRepair
  onTruncation="reject"
  onDiagnostics={({ cardId, closed, failed, rejected, patchErrors, truncations, repairs }) => {
    if (closed) console.info(cardId, { failed, rejected, errors: patchErrors.map(e => e.index),
      incomplete: truncations.length, corrected: repairs.length })
  }} />
```

`parseDiagnostics` 和 `failed` 来自原始输入。`patchErrors[].index` 是传入数组中从零开始的下标。无效 Patch 保留上个有效结果，后续 Patch 仍会执行。`truncations` 和 `rejected` 反映最终数据，后续 Patch 补全数据可解除拒绝。`repairs` 记录流闭合后的展示修复。该回调不跟踪用户操作引起的计算变化。

原有聊天集成继续使用 `@yitom/chat-ui/gen-ui` 或 `@yitom/chat/gen-ui`，保留线程上下文与原提交载荷。单独解析协议可使用 `@yitom/genui-core`。

## 查看图表数据

从 `0.1.3` 开始，`Chart` 的 `chartType` 支持表达式。例如把 `Segmented` 的 `id` 设为 `view`，即可在同一张图上切换类型。

```jsonl
{"type":"Segmented","props":{"id":"view","options":["area","line","bar"],"defaultValue":"area"}}
{"type":"Chart","props":{"chartType":"{{view}}","title":"每月阅读量","xKey":"month","series":[{"key":"pages","label":"阅读量"}],"unit":"页","data":[{"month":"1月","pages":320},{"month":"2月","pages":410}]}}
```

柱状图、折线图和面积图默认显示末项。悬停可以预览，点按可保留选中的读数。用 Tab 聚焦图表后，方向键逐项移动，Home 和 End 跳到首尾，Esc 恢复末项。空值与非数值会留空，零值正常绘制。窄屏会省略部分横轴刻度，读数区始终显示所选项的完整标签。

这些图表使用宿主的 `--chart-1` 至 `--chart-5` 颜色变量。浏览器按容器宽度调整刻度，在服务端或没有 `ResizeObserver` 时按 360 像素的默认宽度布局。

饼图和环形图可点按扇区或图例。用 Tab 聚焦图例后，方向键、Home 和 End 可切换读数，Esc 回到总览。切换年份时，同名季度的选择会保留。环形图使用非负值计算占比。

`Chart.data` 可直接绑定数组，如 `"data":"{{records}}"`。与表格相同，绑定数据中的字符串按原文显示。直接在组件中声明的行仍可逐格使用表达式。柱状图、折线图、面积图、饼图和环形图在没有指定 `series` 时可以用 `yKey` 选择数值列。

长图表会提示显示范围，统计量按显示的数据计算。常规上限为 40 条，水平条形图 16 条、雷达图与热力图 12 条、漏斗图 10 条、瀑布图 14 条、矩形树图 20 条。需要完整统计时先聚合数据，或使用可分页表格。

## 查询后再保存

在 `GenUI` 或 `GenUiCard` 的 `tools` 中分别注册查询和写入。下面的按钮先查剩余页数，再调用本地模拟保存，最后更新回执。也可以打开 Playground 的「查询与保存」调整每天的阅读页数。

```tsx
import { GenUI, type GenUiTools } from '@yitom/genui-react'

const tools: GenUiTools = {
  queries: { remaining: () => 240 },
  mutations: { savePlan: ({ args }) => {
    const days = args.days
    if (typeof days !== 'number' || !Number.isInteger(days) || days < 1) throw Error()
    return '已模拟保存 ' + days + ' 天的计划'
  } },
}
const source = [
  { state: { pages: 20, receipt: '尚未保存' } },
  { type: 'Button', props: { label: '查询并模拟保存', actions: [
    { type: 'query', toolName: 'remaining', resultKey: 'left' },
    { type: 'mutation', toolName: 'savePlan', args: { days: '{{ceil(left / pages)}}' }, resultKey: 'message' },
    { type: 'setState', patch: { receipt: '{{message}}' } },
  ] } },
  { type: 'Text', props: { content: '{{receipt}}' } },
].map(row => JSON.stringify(row)).join('\n')

export function ReadingPlan() {
  return <GenUI cardId="plan" source={source} tools={tools} bare />
}
```

- 只有点击才执行。缺少任一步注册时按钮停用，不会转发给 `onCallTool`、`onAction` 或 `onSubmit`。旧的 `action: "callTool"` 仍使用原有处理方式。下发新格式前请先升级渲染端，旧版可能将未知按钮当成提交。
- 含写入的动作会先校验当前可见的表单字段。同一卡片运行期间阻止重复点击。全部成功后一次更新本地和共享状态。回调抛错或 Promise 被拒绝时停止，界面显示失败步骤，无自动重试。
- 保持 `tools` 引用稳定。更换卡片内容、状态、工具表或卸载组件会取消尚在执行的链。宿主请把回调的 `signal` 传给请求。取消不会撤回服务端已经收到的写入。
- 模型生成的参数、标签和状态均不可信。宿主负责参数校验、鉴权、敏感操作确认和幂等控制。只把允许公开的数据返回给卡片。需要多个写入一起成功时，请在服务端提供一个事务接口。

## 自动加载和刷新

宿主可以给一张卡片配置一个只读 `dataSource`。下面的本地示例每 3 秒检查一次馆藏。模型输出只能描述界面，不能自行启用轮询、选择自动调用的工具或设置刷新频率。

```tsx
import { GenUiQueryCache } from '@yitom/genui-core'
import { GenUI, type GenUiTools } from '@yitom/genui-react'

const tools: GenUiTools = {
  queries: { inventory: async ({ args }) => ({ copies: args.east ? 0 : 3 }) },
  queryCache: new GenUiQueryCache(15_000),
}
const source = [
  { state: { stock: { copies: '…' } } },
  { type: 'Switch', props: { id: 'east', label: '查看东馆', defaultValue: false } },
  { type: 'Text', props: { content: '可借 {{stock.copies}} 本' } },
].map(row => JSON.stringify(row)).join('\n')

export function Inventory() {
  return <GenUI cardId="inventory" source={source} tools={tools} dataSource={{
    toolName: 'inventory', resultKey: 'stock', args: { east: '{{east}}' }, refreshMs: 3000,
  }} />
}
```

- 省略 `refreshMs` 时不会轮询。设置后须为 1000 到 2147483647 之间的整数毫秒。每次请求结束后再计时，轮询会绕过已完成的缓存。隐藏页面暂停轮询，回到页面时刷新。流式生成和助手回复期间暂停加载。
- 参数从表单状态、共享状态及派生字段求值。参数变化后取消旧请求并隐藏旧结果。同一查询刷新失败时，保留上次成功的数据并显示提示。查询结果覆盖展示和按钮动作使用的同名字段，不自动写入表单、共享状态或普通提交。请为 `resultKey` 留出独立字段。
- 写入后重新读取当前卡片的数据源。所有步骤都跳过时按钮显示「已跳过」。轮询结果和按钮条件只用于交互，真实库存、权限和写入条件由服务端再次核实。
- 示例只含公开模拟数据。业务接入时按用户和会话分别创建稳定的 `tools` 与缓存实例，切换账号时清空旧缓存并更换实例。真实请求请传递 `signal`，校验用户可改的参数，只返回允许在卡片内展示和使用的数据。

## 表单校验

```jsonl
{"type":"Checklist","props":{"id":"books","label":"本周书目","items":["气象笔记","远方的灯塔","午后书店"],"minSelected":1,"maxSelected":2}}
{"type":"Input","props":{"id":"note","label":"笔记","multiline":true,"maxLength":80}}
{"type":"Button","props":{"action":"submit","label":"保存计划"}}
```

在 `GenUI` 上传入 `onSubmit`。提交时只校验这张卡片内当前显示的内置字段。首次失败会聚焦第一个需要修改的控件，提示随输入更新。重置会清除提示。校验不会阻止切换标签、修改状态或单独调用工具。

- `Input` 支持 `required`、`minLength` 和 `maxLength`。必填与最短长度忽略首尾空白，最长长度按原文计算。长度按 Unicode 码点计数。选填字段允许留空。
- `Select` 和 `Checklist` 支持 `required`。多选与清单可指定正整数 `minSelected`、`maxSelected`，仅统计当前选项中的不同选择。
- 客户端校验用于改善填写体验。宿主仍需按业务约束检查提交内容，包括隐藏字段和按钮附加的数据。

## 用图表筛选明细

从 `0.1.5` 开始，选中图表中的一项即可把对应的 `xKey` 原值写入 `selectionKey` 指定的状态。下面的示例中，选择第一季度只显示 1 月和 2 月，再次点选或按 Esc 恢复全部记录。在放大视图中，聚焦图表时先按 Esc 清除选择，再按 Esc 关闭弹窗。

```jsonl
{"type":"Chart","props":{"chartType":"donut","title":"季度阅读量","xKey":"quarter","yKey":"pages","selectionKey":"chosenQuarter","data":[{"quarter":"第一季度","pages":730},{"quarter":"第二季度","pages":545}]}}
{"type":"Table","props":{"caption":"月度明细","columns":["quarter","month","pages"],"filter":{"quarter":"{{chosenQuarter}}"},"rows":[{"quarter":"第一季度","month":"1月","pages":320},{"quarter":"第一季度","month":"2月","pages":410},{"quarter":"第二季度","month":"4月","pages":545}]}}
```

- 给 `selectionKey` 使用独立的变量名。初始值为 `null`，也可以由 `state` 预选。图表间共享同一个键时，建议为每行使用唯一且稳定的 `xKey` 值。悬停只预览。省略 `selectionKey` 时，读数保存在图表内部。单值仪表盘不参与选取。
- `filter` 只检查显示列，按原始值和类型匹配。数字 `0` 和布尔值 `false` 是有效条件，`null`、未定义和空字符串表示跳过该列。多个条件需要同时满足，可以叠加 `search`。改变筛选条件后回到第一页，保留排序。若绑定整个对象，记录中的字符串按原文匹配。
- 水平条形图、堆叠柱状图、雷达图、散点图、热力图、漏斗图、瀑布图和矩形树图均可点按或用 Tab 聚焦读数。方向键逐项移动，Home 和 End 到达首尾。热力图用上下键换行，左右键换列。散点图跳过坐标不完整的点。热力图用破折号标示缺失值。

## 搜索、排序与分页

从 `0.1.3` 开始，`Table.search` 可以绑定输入框，`Table.rows` 可以绑定状态中的对象数组。示例中的进度列接受 0 到 100 的数字或百分比字符串。

```jsonl
{"state":{"books":[{"title":"回到天文台","progress":"9%"},{"title":"湖畔的气象站","progress":85},{"title":"星期三的邮局","progress":31}]}}
{"type":"Input","props":{"id":"query","label":"查找书目","description":"清空输入后显示全部书目"}}
{"type":"Table","props":{"caption":"在读","pageSize":2,"search":"{{query}}","rows":"{{books}}","columns":[{"key":"title","label":"书名"},{"key":"progress","label":"进度","align":"right","format":"progress"}]}}
```

- 搜索只匹配显示列，忽略大小写及全半角差异。显式声明 `columns` 可限制显示字段。绑定的数组按数据处理，单元格里的 `{{...}}` 不会再次求值。
- 点击表头可切换升序、降序。数字、千分位与百分比按数值排列，空值在两种顺序中都排在最后。设置 `sortable: false` 可关闭排序。
- 从 `0.1.4` 开始，可选的 `pageSize` 指定每页条数，支持绑定数值。省略或传入无效值时显示全部结果。表格先搜索、排序，再分页。结果只有一页时隐藏翻页按钮。
- 改变关键词、排序或每页条数时回到第一页。数据减少使当前页超出范围时，自动显示新的最后一页。切换标签后，卡片按表格元素 ID 恢复排序和页码。这两个值只在当前卡片内保存，不会写进表单或共享状态。重置卡片会清空它们。
- 用 Tab 进入单选组或标签栏，左右方向键切换，Home 和 End 跳至首尾。单选组也支持上下键，多选项仍可以逐个聚焦。带 `id` 的标签栏初始值取第一项的标识，显式提供的状态优先。

## 数据不完整时的展示（0.1.8）

当 Core 截断数组、文本或对象字段时，`GenUiCard` 默认在卡片顶部显示提示。图表会区分原始输入和实际绘制的条数。表格只对已载入的记录进行排序、筛选和分页。

需要完整数组时，使用 `<GenUI source={source} onArrayTruncation="reject" />`。`GenUiSource` 也支持该属性。两者会在应用全部 Patch 后检查最终快照，仍有截断时显示提示并阻止渲染卡片。后续补丁提供完整数据即可恢复。

要同时拒绝过长文本和对象字段截断，使用 `<GenUI source={source} onTruncation="reject" />`。例如，600 条记录经过 Core 后只保留 500 条，普通柱状图最多绘制 40 条。分页无法找回已丢弃的 100 条记录。

`strictComputed` 可用于 `GenUI` 和 `GenUiCard`，默认关闭。启用后，卡片会显示派生字段错误，省略失败的派生值。用户仍可调整输入让结果恢复。此选项只作用于 `computed`，需要诊断的公式请声明为派生字段，再用 `{{字段名}}` 绑定。

`onParseResult` 仍报告打补丁前的解析结果。宿主使用解析数据计算或直接构造 `GenUiCard` 时，请在 [Core 入口](../genui-core/README.md) 同时启用拒绝策略。

## 主题与可选修复（0.1.7）

已有 shadcn 语义色的项目继续引入 `styles.css`。全新 Tailwind v4 项目可以改用下面的入口，`theme.css` 已包含组件扫描规则。此处将深色变体关联到 `.dark`，已有应用可沿用自己的变体配置。

```css
@import "tailwindcss";
@import "@yitom/genui-react/theme.css";
@custom-variant dark (&:where(.dark, .dark *));
```

```tsx
import { GenUI, GenUiTheme } from '@yitom/genui-react'

export function Preview({ source, streaming }: { source: string; streaming: boolean }) {
  return (
    <GenUiTheme palette="indigo" mode="dark" className="rounded-xl p-4">
      <GenUI cardId="preview" source={source} streaming={streaming} autoRepair />
    </GenUiTheme>
  )
}
```

配色有 `forest`、`indigo`、`amber`，模式有 `light` 和 `dark`，默认松绿浅色。主题变量只应用于包裹区域和对应放大弹层。切换配色时保留同一张卡片上的输入。省略 `GenUiTheme` 即沿用宿主颜色。

`GenUI` 和 `GenUiSource` 的 `autoRepair` 默认关闭。启用后，流结束时先尝试为末行展示组件补齐缺失的最外层右花括号，再应用补丁和有限的布局、图表修正。`onDiagnostics` 的 `repairs` 记录修改，`failed` 反映修复后是否仍解析失败。`onParseResult` 始终提供原始解析结果。需要审阅时，在 Core 层对合并后的文档调用 `repairGenUiSpec`，再向 `GenUiCard` 传递处理后的 `result`。

`Metric` 的 `featured: true` 可突出主指标，将 `sparkline` 放到数值下方并使用完整宽度。默认保留紧凑样式。

## 预览紧凑行

```tsx
function Plan() {
  const source = [
    '["Switch",{"id":"weekend","label":"周末阅读","defaultValue":false}]',
    '["Metric",{"label":"每周","value":"{{weekend ? 105 : 75}} 页"}]',
  ].join('\n')
  return <GenUI cardId="plan" format="compact" source={source} autoRepair />
}
```

`GenUI` 和 `GenUiSource` 默认只按标准协议读取。启用 `format="compact"` 后可以混用标准对象与紧凑组件行，格式应与生成提示词保持一致。传入累积正文，流结束后将 `streaming` 设为 false。若另行启用 `autoRepair`，末行展示组件缺失最外层右方括号或最后两个闭合括号写反时会尝试修复，并由 `onDiagnostics` 报告。

## 根据明细显示指标

`Metric` 可通过 `aggregate` 按同一卡片内的 Chart 或 Table 完整输入计算统计值。示例随源数据或 Patch 更新，初始显示 39 单。

```jsonl
{"id":"orders","type":"Chart","props":{"chartType":"bar","xKey":"day","yKey":"n","data":[{"day":"D1","n":13},{"day":"D2","n":26}]}}
{"type":"Metric","props":{"label":"订单合计","aggregate":{"source":"orders","op":"sum","key":"n"},"unit":" 单"}}
```

支持 `sum`、`avg`、`min`、`max` 和不需要列名的 `count`。汇总在表格筛选、分页和图表显示限制之前完成。明细不完整时显示「—」和原因。若模型另外写入一个不同的 `value`，显示本地计算结果并提示冲突。只有显式设置 `aggregate` 的指标才会从明细复算。

## 组合布局与趋势线（0.1.6）

```jsonl
{"type":"Grid","props":{"columns":3,"spans":[2,1],"gap":"lg"},"children":[{"type":"Chart","props":{"chartType":"line","title":"每周阅读量","height":260,"compactHeight":180,"data":[{"week":"第一周","pages":120},{"week":"第二周","pages":165},{"week":"第三周","pages":135}]}},{"type":"Metric","props":{"label":"累计阅读","value":"420 页","sparkline":[120,285,420]}}]}
{"type":"Tabs","props":{"tabs":[{"id":"summary","label":"概览","content":"本月累计阅读 420 页"},{"id":"details","label":"明细","content":[{"type":"Text","props":{"content":"第二周读得最多"}},{"type":"Progress","props":{"label":"阅读目标","value":420,"max":600}}]}]}}
```

- `Grid.spans` 按子项顺序指定所占列数。对 2、3、4 列网格，容器分别达到 36、48、64 rem 时启用指定列宽，较窄时按单列显示。无效或省略的单项占 1 列。省略整个数组时沿用原有自动布局。隐藏项不会改变后续子项的列宽。
- `Metric.sparkline` 接受数值数组，也可以用 `"{{history}}"` 绑定状态数组。仅展示最近 64 项。空值断开趋势线，少于两个有效数值时仅显示指标。辅助技术可读取趋势线的首末值、最小值和最大值。
- `Chart.compactHeight` 在柱状图、折线图和面积图的绘图区宽度小于 480 像素时生效，高度限制在 150 到 360 像素之间。省略时沿用 `height`。无 `ResizeObserver` 时按默认宽度 360 像素布局。
- `Tabs`、`Accordion` 和 `Stepper` 可直接在各项的 `content` 中填写文本、组件或组件数组。也可继续使用外层 `children`，两者同时声明时优先采用外层子组件。用稳定的 `id` 可以在重新排列标签时保留当前选项。

## 在一张卡片中组合组件

流式接收期间，`Grid` 和 `Stack` 会为 `children` 中已经声明但尚未到达的子项预留位置。每个容器最多保留 12 个空位，流结束后移除未填充的空位。\n\n网格按自身宽度排列。嵌入图表、表格或另一个容器时，窄屏会优先单列显示。`Stepper` 和 `Tabs` 都可以用左右方向键、Home 和 End 切换。需要在更新时调整 `Accordion.items` 的顺序时，请为每一项提供稳定且唯一的 `id`，并同步调整对应的 `children` 顺序。

在浏览器中，自定义渲染器抛出异常时，卡片会在出错组件的位置显示提示，并在数据更新后重试。服务端渲染仍需由宿主处理渲染异常。

### 错误恢复

在同一个已挂载的 GenUI 或 GenUiSource 中，原始输入临时无效或因截断拒绝展示时，保留上一张有效卡片的本地字段值。恢复时按卡片、作用域与默认值匹配，仅恢复仍然存在的字段。更换 cardId 或从空串开始新的流式重播时重新初始化。卸载后需要宿主自行持久化，使用 initialState 和 onStateChange。可在 [Playground](https://yitom486.github.io/genui/#Switch) 切换开关，临时破坏 JSON 后撤销，观察开关状态。
