# 更新日志

## 0.1.2（2026-12-30）

- 新增 `createGenUiStreamParser`，在 JSONL 流式预览中复用已读记录，支持截断与重写。`GenUI` 和 `GenUiSource` 现在使用这个解析器，可通过 `onParseResult` 观察解析进度和诊断。
- 使用 `createGenUiLibrary` 声明自定义组件，同时生成模型说明和属性校验。`createGenUiCatalog` 根据同一份声明推断 React 渲染器的属性类型。原有 `catalog` 接口继续可用。
- 滑块提供可访问名称和带单位的读数。阅读计划示例可离线重播、检查每行输入并模拟格式错误。

## 0.1.1（2026-12-30）

- 修复提交回调同步抛错后按钮无法再次使用的问题。同步报错与异步失败均显示重试提示。
- 切换 `cardId` 后，新卡片可以立即交互。旧卡片迟到的工具结果不会再写入共享状态，同一卡片重新渲染时保留进行中的请求。
- 两个包通过 GitHub Actions 的 OIDC 身份发布。Core 同步升级版本，协议和公开接口保持不变。

## [0.1.0](https://github.com/yitom486/genui/actions/runs/52668021171)（2026-12-30）

- 从 montree-chat 迁出协议、流式解析、共享状态、表达式、Patch、React 渲染器和组件目录。
- 支持按共享状态触发工具请求、同域卡片更新、SSR 和流式预览。
- 独立构建、测试和发布两个 npm 包，不依赖 Chat SDK、ACP 或 Electron。
