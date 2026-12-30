import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

// 单测解析 @yitom/* 到源码（与 tsconfig paths 同表；发版 dist 不影响单测）。
const src = (p: string) => fileURLToPath(new URL(`./packages/${p}`, import.meta.url))
export default defineConfig({
  test: {
    exclude: ['**/node_modules/**', '**/dist/**'],
  },
  resolve: {
    alias: [
      { find: /^@yitom\/genui-core\/(.+)$/, replacement: src('genui-core/src/$1') },
      { find: /^@yitom\/genui-react\/(.+)$/, replacement: src('genui-react/src/$1') },
      { find: '@yitom/genui-core', replacement: src('genui-core/src/index.ts') },
      { find: '@yitom/genui-react', replacement: src('genui-react/src/index.ts') },
    ],
  },
})
