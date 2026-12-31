# GenUI

[打开 Playground 与组件文档](https://yitom486.github.io/genui/) · [示例源码](examples/reading-plan/playground.tsx) · [生成质量评测](benchmark/README.md)

在浏览器选择 33 个组件或 6 个业务案例，直接编辑 JSONL、模拟流式输出、查看输入诊断与交互状态，也可通过 [Chart 示例](https://yitom486.github.io/genui/#Chart) 直达指定组件。源码保存在本页内存中，刷新清空。工具和提交仅作本地演示。运行 `bun run demo` 后打开 `examples/reading-plan/dist/playground.html` 即可离线使用。


从流式 JSONL 渲染交互式 React 卡片。协议、表达式、Patch 和共享状态可以独立使用，无需聊天 SDK 或模型服务。

| npm 包 | 用途 |
|---|---|
| [@yitom/genui-core](packages/genui-core/README.md) | 校验、JSONL 解析、表达式、跨卡片状态与增量更新，无运行时依赖 |
| [@yitom/genui-react](packages/genui-react/README.md) | React 组件、交互、33 种内置组件和 14 种 SVG 图表 |

## 0.2.0 按需接入 BeUI

从 0.1.x 升级时请同步更新两个包。原有 `createGenUiCatalog` 可继续使用，按需加载扩展时改用 `createLazyGenUiCatalog`。

```sh
bun add @yitom/genui-core@^0.2.0 @yitom/genui-react@^0.2.0
```

[周末书单示例](integrations/beui/README.md)演示如何让提示词、校验和 React 共用宿主选定的扩展。展开书架时加载 Bookshelf，选书后加载 StarRating。在仓库根目录运行 `bun run test:beui` 可使用本地打包产物进行端到端验证。默认组件和依赖保持不变。

## 0.1.10 验证结果

[配对实验](benchmark/paired/README.md)记录了三个小模型在 GenUI 与 OpenUI Lang 上的业务正确数、Token 和原始输出。两边各有 42 次生成，结果仅适用于该任务集及提示。

本机与 0.1.9 交替测量，50、100、200 个组件的增量解析累计耗时中位数分别从 1.83、5.70、21.38 ms 降到 1.48、4.89、18.89 ms。只测逐行解析。可用 `node scripts/bench-stream.mjs /path/to/old-core/dist/index.js` 复核。

本次在隔离副本中用打包产物验证了 Montree 的 28 条定向测试和 7 条 Electron 交互用例，以及 Dawnsight 的 106 条聊天与卡片测试。Electron 使用模拟助手，Dawnsight 的验证范围仅含前端。两款产品的发布版本和依赖锁文件另行管理。

## 实时馆藏

本地 Playground 的「实时馆藏」示例每 3 秒刷新模拟库存。切换分馆查看缓存结果，点击按钮按库存显示不同的建议。参阅 [自动加载和刷新](packages/genui-react/README.md#自动加载和刷新) 与 [条件分支和缓存](packages/genui-core/README.md#条件分支与查询缓存)。

## 查询与保存

本地 Playground 的「查询与保存」示例将查询剩余页数、模拟保存计划和更新回执放在同一个按钮里。参阅 [React 接入](packages/genui-react/README.md#查询后再保存) 和 [Core 执行规则](packages/genui-core/README.md#声明式查询与写入)。

## 比较生成格式

在本地生成预览 Studio 的「正文流」下，可分别切换「短提示」和「紧凑行」，查看示例、字符数和实际提示词。Playground 可以直接预览两种 JSONL。SDK 默认继续使用标准对象行。参阅 [Core 选项](packages/genui-core/README.md#短提示和紧凑行可选) 和 [React 接入](packages/genui-react/README.md#预览紧凑行)。

## 试用阅读计划示例

增量解析和扩展组件接口从 `0.1.2` 开始提供。克隆仓库后，在根目录执行以下命令。

```bash
bun install --frozen-lockfile
bun run demo
```

用浏览器直接打开 `examples/reading-plan/dist/index.html`。这个文件包含脚本和样式，无需运行服务器或提供模型密钥。

1. 将每天阅读量设为 15 页。打开「周末也读书」，预计时间从 4 周变成 3 周。日历最后一格显示读完那天的实际页数。
2. 展开「查看 JSONL」，点击「重播生成过程」。页面用固定样本模拟逐行到达，流结束后可操作控件。
3. 点击「插入错误行」，检查第 4 行的诊断和其他组件。移除错误行后保留当前选择。

[协议和组件声明](examples/reading-plan/library.ts)可供服务端生成模型提示词。[React 示例](examples/reading-plan/reading-plan.tsx)把同一份声明绑定到自定义组件，[演示页面](examples/reading-plan/preview.tsx)用 `onStateChange` 和 `onParseResult` 分别更新日历与解析信息。

### 年度阅读报告

打开同一目录的 `report.html` 即可查看第二个离线示例。两张指标卡用趋势线显示累计阅读量与达标进度。宽屏按 2 比 1 并排显示月度走势图和季度环形图，窄屏自动堆叠。切换面积图、折线图、柱状图、热力图或雷达图，点选月份即可对照两年的记录。选择环形图的一个季度后，可在「月度明细」和「季度汇总」间切换。切换年份时保留所选季度，再次点选或按 Esc 查看全年。联动使用 [`Chart.selectionKey` 和 `Table.filter`](packages/genui-react/README.md#用图表筛选明细)。「重播生成过程」会按顺序送入指标、图表选择器、图表和操作提示。数据来自[示例源码](examples/reading-plan/report.tsx)中的两组模拟记录。

### 书架与本周计划

打开 `examples/reading-plan/dist/bookshelf.html`。点击「页数」后翻到第二页，切换到「本周计划」再返回，书架会保留排序和页码。在「在读」中搜索「自然」，会显示 2 条记录。清空搜索，点击「进度」可按百分比排序。在「本周计划」选择一至两本书，填写可选的阅读笔记后点击「保存本周计划」。如果漏选书目或笔记超出 80 个字符，提交时会定位到需要修改的控件。切换标签保留输入，重置或刷新后清空。

[书架源码](examples/reading-plan/bookshelf.tsx)用一张 GenUI 卡片组合表格和表单。所有书目均为模拟数据，交互只在页面内运行。

### 生成预览

打开 `examples/reading-plan/dist/studio.html`，选择数据看板、方案对比、交互表单或步骤指南。切换「正文流」和「工具调用」，展开提示词即可查看发送给模型的完整文本。长度按 JavaScript 字符串长度计算，实际 token 数随模型变化。

[示例源码](examples/reading-plan/studio.tsx)直接使用内置示例，不发送网络请求。在数据看板里切换「查看原始效果」和「应用修复」，可观察网格、图表类型与数据列的变化。交互表单可用来验证更换主题是否保留勾选项。

## 在 React 中使用

```bash
npm install @yitom/genui-react react react-dom
```

```tsx
import { GenUI } from '@yitom/genui-react'

const source = [
  '{"state":{"episodes":3},"computed":{"minutes":"episodes*24"}}',
  '{"type":"Text","props":{"content":"预计时长 {{minutes}} 分钟"}}',
  '{"type":"Button","props":{"label":"确认","action":"submit"}}',
].join('\n')

export function WatchTime() {
  return <GenUI cardId="watch" source={source}
    onSubmit={({ state }) => { console.log(state.episodes) }} />
}
```

在 Tailwind CSS v4 的入口样式表中加入 `@import "@yitom/genui-react/styles.css";`。组件使用 shadcn 语义颜色，完整说明见 [React 接入指南](packages/genui-react/README.md)。

流式更新时让 `source` 保持累计正文，并设置 `streaming`。流结束后恢复交互。需要跨卡片联动时，用同一个 `GenUiScopeProvider` 包裹相关卡片，在各自的首行元数据中设置相同的 `sharedScope`。宿主负责校验工具调用和持久化。

## 开发与测试

```bash
bun install --frozen-lockfile
bun run typecheck
bun run lint:ext
bun run test -- --maxWorkers=2
bun run test:browser
bun run check:benchmark
bun run check:release
bash scripts/check-packages.sh
```

浏览器回归构建四个示例并检查 320、390、768、1366 像素宽度和关键交互。默认使用 `/usr/bin/google-chrome`，可通过 `CHROME_BIN` 指定可执行文件，或运行 `bunx playwright install chromium` 安装备用浏览器。

`check:benchmark` 离线检查 150 个参考用例和反例。真实模型评测单独运行，详见[任务、复现命令与结果](benchmark/README.md)。数据完整性策略和计算诊断见 [Core 文档](packages/genui-core/README.md)，卡片拦截与交互纠错见 [React 文档](packages/genui-react/README.md)。

最后一步在临时目录里安装 npm 压缩包并用 Node 做服务端渲染测试，可发现工作区别名掩盖的依赖缺失。

用 `bun run bench:stream` 对比整段重解析和增量预览。脚本分别逐行输入 50、100、200 个文本组件，两个方法使用相同的累计字符串，校验最后一个预览结果一致。每组预热两轮，再取七轮累计耗时的中位数。结果只包含解析，不计流结束时的完整校验、网络与 React 渲染。

## 发布

两个包使用同一个版本号。开发期间的多轮改动合并到同一个待发布版本，更新日志只保留一个待发布条目。上一个版本实际发布后，再为下一次发布递增补丁号。调整 React 包对 Core 的依赖范围后，更新锁文件。从默认分支手动运行 `publish.yml` 并输入版本号，或推送匹配标签（例如 `pkg-v0.1.2`）。工作流依次发布并校验 Core 和 React，重复运行时跳过同仓库已发布版本。

两个包均已绑定 [npm Trusted Publisher](https://docs.npmjs.com/trusted-publishers/)。GitHub Actions 使用 `yitom486/genui` 的 `publish.yml` 通过 OIDC 直接发布，Environment 留空。工作流仅在发布任务中授予 `id-token: write`，无需配置 npm 写入令牌。

npm 接受上传后可能要几分钟才能公开新版本。工作流最多为每个包等待十分钟。如果等待超时，先检查对应版本是否已能从 npm 下载，再用同一版本重跑。工作流会核对已发布包的仓库和版本，跳过已完成的包。

## 来源

代码从 [montree-chat 的合并提交](https://github.com/yitom486/montree-chat/commit/2c06ed4c8bf723a4b31656e74a7d9ed7b4c47e19) 迁出。聊天线程、模型追问和宿主工具适配由 [montree-chat](https://github.com/yitom486/montree-chat) 维护。原聊天项目可继续通过 `@yitom/chat/gen-ui` 接入。

[MIT License](LICENSE)
