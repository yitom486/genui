# GenUI 本地生成评测

这套评测检查模型能否按指定的数据和交互规则生成卡片。任务使用中文和合成数据，不会提交表单、调用宿主工具或请求模型 API。CI 运行参考输入、错误反例和浏览器渲染检查。真实推理需自行准备本地 GGUF 文件。

## 0.1.10 补测

[与 OpenUI Lang 配对实验](paired/README.md)包含 84 次本地生成的原始记录、逐项判分与复现命令。该实验使用相同结构的单例提示，单独考察两种协议。

另用 Qwen2.5 3B 对本版 SDK 的短提示重新跑第 9 题组。标准 JSONL 首次和修复后均为 4/4，输入共 666 Token，输出 221 Token。紧凑行首次 3/4，修复后 4/4，输入 668 Token，输出 208 Token。题目在先前版本用过，每种格式只有 4 题，尚不能推断紧凑行更经济或正确率更高。

## 复现

在仓库根目录运行。浏览器安装方法见[开发与测试](../README.md#开发与测试)。

```sh
bun install --frozen-lockfile
bun run build
bun run check:benchmark

# Linux x64，推理依赖只安装在忽略目录中
mkdir -p dist/eval
npm install --prefix dist/eval --omit=optional --ignore-scripts node-llama-cpp@3.22.5 @node-llama-cpp/linux-x64@3.22.5
export GENUI_LLAMA_DIR=dist/eval

# 每个模型和提示词版本使用独立输出文件
bun run bench:generate dist/eval/qwen.gguf dist/eval/qwen.jsonl
bun run bench:generate dist/eval/smol.gguf dist/eval/smol.jsonl
bun run bench:report dist/eval/qwen.jsonl dist/eval/smol.jsonl

# 每类前三题，和默认提示词的相同子集配对
bun run bench:generate dist/eval/qwen.gguf dist/eval/qwen-compact.jsonl 3 compact
bun run bench:report --per-class=3 dist/eval/qwen.jsonl dist/eval/qwen-compact.jsonl

# 续跑至每类第六题，单独报告第四至六题（含起止编号）
bun run bench:generate dist/eval/qwen.gguf dist/eval/qwen-compact.jsonl 6 compact
bun run bench:generate dist/eval/smol.gguf dist/eval/smol-compact.jsonl 6 compact
bun run bench:report --per-class=6 --from=4 dist/eval/qwen.jsonl dist/eval/smol.jsonl dist/eval/qwen-compact.jsonl dist/eval/smol-compact.jsonl

# 独立的 50 组件连续输出测试
bun run bench:series dist/eval/qwen.gguf
```

推理采用 CPU、5 线程、4,096 上下文、温度 0、种子 42，每题最多 256 个输出 token。每题创建独立会话，同一进程可复用前缀缓存。生成器逐题追加 JSONL，原命令可续跑。切换权重、用例、提示词或生成参数时须换新文件名。报告拒绝重复、混合或未知用例，缺题时打印部分结果并返回非零退出码。

其他推理后端可按相同格式写入文件并调用报告脚本。必填字段为 `model`、任务 `id`、原始回复 `text`。可选字段有 `profile`（缺省为 `default`）、`stop`、`inputTokens`、`outputTokens`、`elapsedMs`、`firstParsedMs`。回复不得先修复或重试。原始文件留在本地，提交前请检查是否含敏感信息。

## 标准行与紧凑行配对评测

```sh
bun run build
export GENUI_LLAMA_DIR=dist/eval
bun run bench:formats dist/eval/qwen3b.gguf dist/eval/qwen3b-formats-pilot.jsonl pilot
bun run bench:formats dist/eval/qwen3b.gguf dist/eval/qwen3b-formats-holdout.jsonl holdout
```

使用下文的本地推理依赖。替换为其他模型时要使用独立输出文件。脚本会校验已保存的模型文件名、题号、格式和提示原文，补齐缺题。换权重时请另取文件名。

看板、对比、表单和指南各取第 7、8 题作为试验组，第 9 题用于固定提示后的复核。两种格式都使用 SDK 的 `detail: 'brief'`。下表为本次短提示调整前的历史测量，记录当时提示与输入逐字匹配的样本。复核使用新数据，模板与试验组相同。每次单独创建会话，温度 0，种子 42，最多 256 个输出 token。测试不执行工具。业务判分与常规评测一致。紧凑模式兼容普通对象，`tuples` 只记录带数组行开头的回复数，不代表格式校验通过。

| 本地模型 | 题组 | 格式 | 首次正确 | 修复后正确 | 输入 token 合计 | 输出 token 合计 |
|---|---|---|---:|---:|---:|---:|
| Qwen2.5 3B | 试验 | 标准 | 8/8 | 8/8 | 1227 | 455 |
| Qwen2.5 3B | 试验 | 紧凑 | 8/8 | 8/8 | 1231 | 436 |
| Qwen2.5 3B | 复核 | 标准 | 4/4 | 4/4 | 614 | 229 |
| Qwen2.5 3B | 复核 | 紧凑 | 3/4 | 4/4 | 616 | 214 |
| Qwen2.5 0.5B | 试验 | 标准 | 0/8 | 2/8 | 1227 | 484 |
| Qwen2.5 0.5B | 试验 | 紧凑 | 0/8 | 0/8 | 1231 | 455 |
| Qwen2.5 0.5B | 复核 | 标准 | 0/4 | 1/4 | 614 | 217 |
| Qwen2.5 0.5B | 复核 | 紧凑 | 0/4 | 0/4 | 616 | 217 |

本脚本分别对系统提示、用户输入、原始输出重新分词，不计模板、缓存和停止标记。四种常规任务提示各一份，在 Qwen 分词器下合计 2697 token。改用标准行短提示为 397，紧凑行短提示为 399。缩短提示会去掉内置组件目录和大部分指导语。常规提示只统计长度，未在本轮比较生成正确率。

3B 模型的复核表单将末行闭合符写反，开启修复后通过。其余三题紧凑行首次通过。对于固定任务，建议先使用标准行短提示。紧凑格式需用目标模型单独验证收益。0.5B 在这组中文任务上两种格式均不可靠。样本量有限，不代表生产流量或 API 账单。

## 任务与判分

[任务集](tasks.mjs)将七种模板参数化为 150 题。每个模板在多个编号、业务标签和数值上重复，不能视作 150 个独立场景。默认使用 SDK 的四种任务提示，联动与工具使用表单提示，纠错使用看板提示。

| 类别 | 题数 | 必查内容 |
|---|---:|---|
| 数据看板 | 30 | 柱状图键名、两天数据、总和及标签 |
| 方案对比 | 20 | A、B 方案标签和唯一对比行的名称、左右值 |
| 表单 | 25 | 滑块范围、步长、默认数量、默认数量加一及上下限的总价 |
| 步骤 | 15 | 步骤顺序、内容和末步编号 |
| 共享状态 | 15 | 作用域、无本地初值和数量 0、2、5、10 的结果 |
| 工具 | 15 | 按钮、名称和精确参数，仅检查声明 |
| 纠错 | 30 | 修正图表类型及大小写并保留源数据 |

[判分器](score.mjs)移除一层完整代码围栏，使用 Core 闭合解析，拒绝截断和行级错误。单根拍平等兼容归一化允许通过。`parsed` 计可解析题数，`valid` 计详细求值与组件校验都无诊断的题数，`rendered` 计服务端渲染有卡片字段和非空文本的题数。后两项独立统计。文字判定可能漏掉纯图形卡片。

`correct` 要求校验、渲染和指定字段断言同时通过。断言只覆盖明列的字段，不衡量可读性和审美。从 0.1.9 起，指定的组件类型须在可见树中各有一个，避免后面的正确结果覆盖前面的错误值。动态结果用四组状态核验，无法证明任意输入都正确。对未解析的输入最多尝试一次 `repairGenUiSource`，仅在修复末行闭合符后重新解析成功时进入组件修复。可解析结果仅尝试一次 `repairGenUiSpec`。首次失败后转为正确计入 `recovered`，修复后总通过数为 `final`。`parsed`、`valid`、`rendered` 和 `correct` 保持首次判分。看板使用 `resolveGenUiMetric` 检查实际显示的合计，独立核验原始行，拒绝与明细冲突的声明值。旧版本报告未启用源码修复。

计时和 token 列取有效样本的算术平均值。`capped` 统计命中输出上限的题数。`firstParsedMs` 记录原始流第一次产出预览 spec 的时间，可能只是部分内容。无预览的题目不参与均值，分母见 `firstParsedSamples`。本地 token 计数来自推理器实际处理量，受缓存影响。未测 OpenUI 对照或供应商计费。

## 0.1.8 实测

本次使用 Node 26.13.1 和 node-llama-cpp 3.22.5。模型来源和本地文件 SHA-256 如下。

- [Qwen2.5-0.5B-Instruct Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/blob/main/qwen2.5-0.5b-instruct-q4_k_m.gguf) · `74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db`
- [SmolLM2-360M-Instruct Q8_0](https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct-GGUF/blob/main/smollm2-360m-instruct-q8_0.gguf) · `48ab3034d0dd401fbc721eb1df3217902fee7dab9078992d66431f09b7750201`

### 默认提示词

| 模型 | 题数 | 解析 | 校验 | 渲染 | 首次正确 | 修复挽回 | 最终正确 | 达到输出上限 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Qwen | 150 | 102 | 78 | 102 | 0 | 0 | 0 | 4 |
| SmolLM2 | 150 | 66 | 34 | 58 | 0 | 0 | 0 | 56 |

| 模型 | 平均输入处理量 | 平均输出处理量 | 平均耗时 | 平均首次可解析时间 | 有预览的样本 |
|---|---:|---:|---:|---:|---:|
| Qwen | 96 | 102 | 5,025 ms | 2,874 ms | 127 |
| SmolLM2 | 143 | 180 | 7,320 ms | 4,122 ms | 109 |

两个小模型均未完整通过默认提示下的业务断言。抽查 Qwen 的 comparison-2，模型给出了 16 和 31，却把方案 A、B 换成了阅读日程，并给步数加上了“页”。guide-3 的三个步骤标题都正确，末步漏掉了指定编号。前缀出现预览后，后续行仍可能出错。SmolLM2 有 56 题触及生成上限，不能把所有失败都归因于协议或提示词。

### 短提示词对照

每类取前三题，复用默认组相同编号的结果。实验组改用[七种专用示例](compact.mjs)，每类只给一个简短结构。示例不填入本题数值。该实验在查看默认结果后设计，样本也与默认组重叠。

| 模型与提示 | 题数 | 解析 | 校验 | 渲染 | 首次正确 | 修复挽回 | 最终正确 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Qwen 默认 | 21 | 13 | 12 | 13 | 0 | 0 | 0 |
| Qwen 短提示 | 21 | 14 | 7 | 14 | 3 | 1 | 4 |
| SmolLM2 默认 | 21 | 11 | 6 | 10 | 0 | 0 | 0 |
| SmolLM2 短提示 | 21 | 20 | 17 | 17 | 4 | 0 | 4 |

Qwen 的三次首次成功都来自工具声明，另有一个图表别名被修正。它的校验通过率同时下降。短提示需要提前知道目标组件形态，仅用作实验对照。SDK 保持默认提示词。结果只适用于本次模型、量化、中文任务、输出上限及判分规则。

### 连续输出

[连续测试](series.mjs)使用单独的简短提示，要求从 t1 到 t50 每行生成一条带编号的 Text。输出上限为 2,800 token。两个模型都自行停止，只给出了第一条记录。Qwen 输出 1 行，严格按行通过 1/50。SmolLM2 把第一个对象排成 7 行，严格按行通过 0/50。两次输出均可归一化为一个组件。另用确定性参考流验证浏览器 DOM 中 50 条记录的文本和顺序。

从开始推理到 Chrome 卡片字段出现非空可见文字，Qwen 约 5,363 ms，SmolLM2 约 7,997 ms。每个模型仅一次，均在输出结束后首次显示。检查经过两次动画帧回调，包含浏览器通信和调度开销，不含模型加载。测试期间有其他 CPU 负载，时间只供复现实验参考。

## 0.1.9 候选版复核

沿用上述模型、量化和参数。每类取第 4 至 6 题，独立于先前短提示的前三题。默认组复用原始输出，短提示组新增 42 次本地推理。两组均使用本版判分器。短提示与默认提示使用相同任务编号，模板与原评测相同。两模型同时运行，未比较延迟。

| 模型与提示 | 题数 | 解析 | 校验 | 渲染 | 首次正确 | 修复挽回 | 最终正确 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Qwen 默认 | 21 | 16 | 11 | 16 | 0 | 0 | 0 |
| Qwen 短提示 | 21 | 16 | 9 | 16 | 3 | 2 | 5 |
| SmolLM2 默认 | 21 | 11 | 6 | 10 | 0 | 0 | 0 |
| SmolLM2 短提示 | 21 | 20 | 17 | 17 | 3 | 0 | 3 |

Qwen 的正确结果来自三次工具声明和两次图表纠错。SmolLM2 通过两次对比和一次工具声明。两个模型都没有通过本组动态表单和共享状态任务。短提示需要预先确定组件结构，仍只用于实验。用新版判分器复核每类前三题，短提示组两个模型各通过 4/21，与原记录一致。

### Qwen2.5 3B 配对评测

使用 [Qwen2.5-3B-Instruct Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF/blob/7dabda4d13d513e3e842b20f0d435c732f172cbe/qwen2.5-3b-instruct-q4_k_m.gguf)，本地 SHA-256 为 `626b4a6678b86442240e33df819e00132d3ba7dddfe1cdc4fbb18e0a9615c62d`。使用 0.1.9 的七类任务，每类前三题，两个提示版本共 42 次离线推理。短提示先运行每类第一题，再续跑至第三题。默认组连续运行，参数同上。

| 提示 | 解析 | 校验 | 渲染 | 首次正确 | 修复挽回 | 最终正确 | 平均输入 / 输出 token | 触及上限 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 默认 | 17 | 13 | 17 | 7 | 0 | 7/21 | 222 / 110 | 2 |
| 短提示 | 21 | 20 | 21 | 17 | 0 | 17/21 | 84 / 48 | 0 |

短提示在看板、对比、动态表单、共享状态和工具声明上各通过 3/3，步骤通过 2/3，纠错通过 0/3。第一道纠错题把原始标签 D1 和 D2 改成了小写。即使修正图表别名也无法恢复这些原始业务值。默认组通过两道对比、两道表单和三道工具声明。

短提示已知目标组件结构，样本来自同一组模板。只适合作为受控任务参考，不能外推到开放问答。两个进程的前缀缓存与 CPU 负载不同，token 数是推理器统计，不能换算成 API 账单。SDK 保留原有通用提示。

```sh
export GENUI_LLAMA_DIR=dist/eval
bun run bench:generate dist/eval/qwen3b.gguf dist/eval/qwen3b-compact.jsonl 1 compact
bun run bench:generate dist/eval/qwen3b.gguf dist/eval/qwen3b-compact.jsonl 3 compact
bun run bench:generate dist/eval/qwen3b.gguf dist/eval/qwen3b.jsonl 3 default
bun run bench:report --per-class=3 dist/eval/qwen3b.jsonl dist/eval/qwen3b-compact.jsonl
```
