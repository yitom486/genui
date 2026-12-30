# GenUI

从流式 JSONL 渲染交互式 React 卡片。协议、表达式、Patch 和共享状态可以独立使用，无需聊天 SDK 或模型服务。

| npm 包 | 用途 |
|---|---|
| [@yitom/genui-core](packages/genui-core/README.md) | 校验、JSONL 解析、表达式、跨卡片状态与增量更新，无运行时依赖 |
| [@yitom/genui-react](packages/genui-react/README.md) | React 组件、交互、33 种内置组件和 14 种 SVG 图表 |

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
bun run build
bun run check:release
bash scripts/check-packages.sh
```

最后一步在临时目录里安装 npm 压缩包并用 Node 做服务端渲染测试，可发现工作区别名掩盖的依赖缺失。

## 发布

两个包同步升级版本。调整 React 包对 Core 的依赖范围后，更新锁文件。从默认分支手动运行 `publish.yml` 并输入版本号，或推送匹配标签（例如 `pkg-v0.1.1`）。工作流依次发布并校验 Core 和 React，重复运行时跳过同仓库已发布版本。

两个包均已绑定 [npm Trusted Publisher](https://docs.npmjs.com/trusted-publishers/)。GitHub Actions 使用 `yitom486/genui` 的 `publish.yml` 通过 OIDC 直接发布，Environment 留空。工作流仅在发布任务中授予 `id-token: write`，无需配置 npm 写入令牌。

npm 接受上传后可能要几分钟才能公开新版本。工作流最多为每个包等待十分钟。如果等待超时，先检查对应版本是否已能从 npm 下载，再用同一版本重跑。工作流会核对已发布包的仓库和版本，跳过已完成的包。

## 来源

代码从 [montree-chat 的合并提交](https://github.com/yitom486/montree-chat/commit/2c06ed4c8bf723a4b31656e74a7d9ed7b4c47e19) 迁出。聊天线程、模型追问和宿主工具适配由 [montree-chat](https://github.com/yitom486/montree-chat) 维护。原聊天项目可继续通过 `@yitom/chat/gen-ui` 接入。

[MIT License](LICENSE)
