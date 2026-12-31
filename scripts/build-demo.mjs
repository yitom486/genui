import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'

const dir = 'examples/reading-plan'
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
const css = run('tailwindcss', ['-i', dir + '/preview.css', '--minify'])
const js = run('bun', ['build', dir + '/main.tsx', '--target=browser', '--format=iife', '--production', '--minify'])
mkdirSync(dir + '/dist', { recursive: true })
for (const [file, title] of [['index', '阅读计划'], ['report', '年度阅读报告'], ['bookshelf', '我的书架'], ['studio', '生成预览'], ['playground', 'Playground']]) {
  const output = dir + '/dist/' + file + '.html'
  const attr = ' data-demo="' + file + '"'
  writeFileSync(output, [
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>' + title + ' · GenUI</title><link rel="icon" href="data:,">',
    '<style>' + css + '</style><body class="bg-background"><div id="root"' + attr + '></div>',
    '<script>' + js.replace(/<\/script/gi, '<\\/script') + '</script></body></html>',
  ].join('\n'))
  console.log(output)
}

// Keep the offline examples and the public site on the same entry points.
copyFileSync(dir + '/dist/index.html', dir + '/dist/reading.html')
