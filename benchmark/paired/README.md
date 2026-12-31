# GenUI 0.1.10 与 OpenUI Lang 配对实验

2026-12-31，本地 CPU。三个小模型在七类任务上各做两道题，每题分别生成两种格式，一共 84 次。固定选用 [任务集](../tasks.mjs) 每类第 4、5 题，本次重新推理。它们在历史 GenUI 评测中出现过，不是独立盲测。

## 业务正确数

| 模型 | GenUI 首次 | OpenUI 首次 | GenUI 修复后 | OpenUI 补根声明后 |
|---|---:|---:|---:|---:|
| Qwen2.5 3B | 11/14 | 0/14 | 11/14 | 3/14 |
| Qwen2.5 0.5B | 2/14 | 3/14 | 5/14 | 3/14 |
| SmolLM2 360M | 3/14 | 1/14 | 3/14 | 1/14 |
| 合计 | 16/42 | 4/42 | 19/42 | 7/42 |

这个结果仅适用于下述协议、示例和判分方式。GenUI 在 3B 模型上的差距最大，0.5B 模型首次正确数则由 OpenUI 领先。两套方案整体成功率都偏低，生产接入仍应校验数据和工具参数。

| 协议 | 合计输入 Token | 合计输出 Token | 平均生成时间 |
|---|---:|---:|---:|
| GenUI | 6276 | 2149 | 3563 ms |
| OpenUI | 5712 | 2994 | 2782 ms |

各模型使用自身 tokenizer，分别统计系统提示、用户任务和生成文本，不含聊天模板。相加只描述这批输出，不能换算成通用费用。两个 Qwen 模型的 OpenUI 输出平均更短，SmolLM2 在 OpenUI 上多次达到长度限制，拉高了总量。并行的构建和文件复制会影响 CPU 耗时，未测首个可见组件时间。

## 对比边界

- [配对提示](cases.mjs) 各给一个同类示例，保留相同数据与要求，只转换对应语法。GenUI 使用实验用 JSONL 示例，未使用 SDK 默认长提示或新版短提示。按题交替生成顺序。温度 0，种子 42，上限 256 Token，4096 上下文，5 个 CPU 线程。
- GenUI 使用真实解析器和 React 服务端渲染。OpenUI 使用 `@openuidev/react-lang@1.2.1` 的解析器和 React Renderer，配合本实验定义的 Panel 和六个组件，输出可检查属性。共享作用域通过 Panel 属性和宿主初值模拟。这里检验模型能否生成正确的结构、数值和动态绑定，未对比两个框架的视觉组件、完整宿主生态或实际工具执行。
- [判分器](judge.mjs) 校验组件数量、字段、数据、交互变量和工具参数。动态任务另代入多组值。OpenUI 对照包含 14 个参考答案、14 个错配答案和 4 个静态反例。两侧都去掉完整 Markdown 围栏。首次正确计分后，GenUI 尝试展示组件闭合及图表等保守修复，OpenUI 只给缺少根声明的 Panel 补 `root =`。修复规则不同，优先比较首次正确。
- 例如 Qwen 0.5B 的 GenUI 对比题中，两条结果末尾均缺少右花括号，修复后数据正确。Qwen 3B 的部分 OpenUI 输出缺少根声明。详见[逐条原始输出](samples)。

## 离线复核

在仓库根目录执行。只重新判分无需权重。可用 `OPENUI_DIR` 指向已有 OpenUI 依赖目录。

```sh
bun install --frozen-lockfile
bun run build
npm install --prefix dist/eval/openui --ignore-scripts @openuidev/react-lang@1.2.1 zod@4.6.7 react@19.3.1 react-dom@19.3.1
node benchmark/paired/judge.mjs benchmark/paired/samples --save
```

结果写入 `dist/paired-scores.json`。重新生成时，按[评测说明](../README.md)准备 node-llama-cpp 3.22.5 和三份本地权重，分别命名为 qwen3b.gguf、qwen.gguf 和 smol.gguf。新运行写在独立目录，自动跳过已有题目。更改权重或提示后请先将 `dist/eval/paired-run` 移到其他位置。

```sh
node benchmark/paired/generate.mjs dist/eval/qwen3b.gguf dist/eval/qwen.gguf dist/eval/smol.gguf
node benchmark/paired/judge.mjs dist/eval/paired-run --save
```
