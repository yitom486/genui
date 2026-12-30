import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'

const dir = 'examples/reading-plan'
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
const css = run('tailwindcss', ['-i', dir + '/preview.css', '--minify'])
const js = run('bun', ['build', dir + '/main.tsx', '--target=browser', '--format=iife', '--production', '--minify'])
const output = dir + '/dist/index.html'
mkdirSync(dir + '/dist', { recursive: true })
writeFileSync(output, [
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width, initial-scale=1">',
  '<title>阅读计划 · GenUI</title><link rel="icon" href="data:,">',
  '<style>' + css + '</style><body class="bg-background"><div id="root"></div>',
  '<script>' + js.replace(/<\/script/gi, '<\\/script') + '</script></body></html>',
].join('\n'))
console.log(output)
