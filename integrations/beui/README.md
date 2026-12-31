# 用 BeUI 扩展 GenUI

示例用 [Bookshelf](https://beui.dev/components/motion/bookshelf) 展示周末书单，用 [Star Rating](https://beui.dev/micro-interactions/star-rating) 给整份书单评分。两者均由官方 shadcn CLI 安装到宿主，GenUI 本身没有新增运行时依赖。

## 本地验证

在仓库根目录安装工作区依赖后运行 `bun run test:beui`。需要 Bun、Node、npm、联网访问组件注册表，以及 Playwright Chromium 或本机 Chrome（可设置 `CHROME_BIN`）。脚本把本地两个包打成 tarball，在新的 `dist/beui-*` 目录安装，检查类型，构建 Tailwind v4 和 ESM 分包，最后用 Chrome 测试。此项需要联网，独立于常规单测。

命令最后打印静态站点目录。可以用 `python3 -m http.server 4173 --bind 127.0.0.1 --directory <打印的目录>` 预览，进入 http://127.0.0.1:4173/ 。

1. 首屏只显示书单介绍和内置开关。
2. 展开书架后加载书架模块，选择一本书后加载评分模块。
3. 选择四星，按 Escape 收起书封，重新选书后仍显示四星。评分属于整份书单。

## 在已有宿主中配置

使用 React 19.2+、Tailwind CSS v4 和配套的 GenUI Core、React 0.2.0 包。已有 shadcn 项目可参考 [components.json](components.json) 合并 `registries.@beui`，保留自己的别名和样式入口。根据需要安装组件。

```sh
bunx --bun shadcn add @beui/bookshelf @beui/star-rating
```

宿主已有 shadcn 语义色时，在 Tailwind 入口引入 `@yitom/genui-react/styles.css`。独立示例使用 `@yitom/genui-react/theme.css` 和 `GenUiTheme`。适配文件使用 `@/components/motion/*`，别名不同请按 CLI 输出修改。

- [definitions.ts](definitions.ts) 只依赖 Core。前后端共用同一份选择，用 `library.promptFor({ intent: 'guide' })` 生成提示词，用 `library.validate(spec)` 检查模型输出。
- [main.tsx](main.tsx) 在模块顶层声明固定的导入函数。宿主决定允许的路径，模型只能引用组件名。打包器需支持动态导入和代码分割。
- [bookshelf.tsx](bookshelf.tsx) 检查数量、书名和 ID，忽略模型传入的封面 URL 与颜色。它写入 `selectedBook`。[star-rating.tsx](star-rating.tsx) 读写 `rating`。复用到多组独立书单时，应为每组分配独立状态。

### 只需要书架

已安装两个组件时，只需将 [definitions.ts](definitions.ts) 最后一行的选择改为 `['Bookshelf']`。评分会从模型提示、校验允许列表和 React 目录中移除，示例会自动隐藏评分说明。

若要从项目中彻底省去评分，安装时只选 `@beui/bookshelf`，只复制书架适配文件，并将 [main.tsx](main.tsx) 的 `loaders` 改为以下内容。保留动态导入路径时，打包器仍可能为它生成文件。

```ts
const loaders = { Bookshelf: () => import('./bookshelf') }
```

这套选择和加载机制只涉及扩展组件。33 个内置组件仍由默认目录提供。接入其他 React 组件库时需要提供对应的声明和适配文件。
