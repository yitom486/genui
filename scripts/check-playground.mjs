import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'
import { GEN_UI_BUILTIN_TYPES } from '../packages/genui-core/dist/index.js'

const executablePath = process.env.CHROME_BIN || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined)
const browser = await chromium.launch({ executablePath, chromiumSandbox: !process.env.CI })
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  page.setDefaultTimeout(6000)
  const url = new URL('../examples/reading-plan/dist/playground.html', import.meta.url).href
  await page.goto(process.env.PLAYGROUND_URL || url)
  const button = name => page.getByRole('button', { name, exact: true })
  const input = page.locator('#source')
  const preview = page.locator('[data-preview]')
  await input.waitFor()
  if (process.env.CAPTURE_SITE) await page.screenshot({ path: process.env.CAPTURE_SITE })
  const original = await input.inputValue()
  await button('模拟流式').click()
  await button('结束模拟').waitFor()
  await button('模拟流式').waitFor({ timeout: 20000 })
  await input.fill('{"type":"Text","props":{"content":"即时预览成功"}}')
  await preview.getByText('即时预览成功').waitFor()
  await input.fill('{')
  await page.getByText('请检查输入是否为完整的 JSON 或 JSONL。').waitFor()
  await button('重置').click()
  assert.equal(await input.inputValue(), original)
  for (const width of [1366, 320, 390, 768]) {
    await page.setViewportSize({ width, height: 880 })
    if (width === 320) await button('深色').click()
    if (width === 390) await button('深色').click()
    const mode = width === 320 ? 'dark' : 'light'
    await page.locator('[data-gen-ui-mode="' + mode + '"]').first().waitFor()
    const names = [ ...GEN_UI_BUILTIN_TYPES, 'dashboard', 'comparison', 'guide', 'form' ]
    for (const name of names) {
      if (width < 1024) await page.getByRole('button', { name: /示例与组件/ }).click()
      await page.locator('a[href="#' + name + '"]').click()
      await page.locator('h1 span').getByText(name, { exact: true }).waitFor()
      await preview.locator('[data-gen-ui-fields]').first().waitFor({ state: 'attached' })
      const details = await page.evaluate(() => ({
        width: document.documentElement.scrollWidth,
        text: document.querySelector('[aria-live="polite"]')?.textContent,
      }))
      if (details.width !== width) errors.push(name + ' overflow ' + width + ' -> ' + details.width)
      if (!details.text?.includes('解析通过')) errors.push(name + ' ' + details.text)
      if (name === 'Switch') {
        await preview.getByRole('switch').click()
        await page.getByText(/"weekend": false/).waitFor()
      }
    }
    console.log(width, mode, names.length, 'examples')
  }
  assert.deepEqual([...new Set(errors)], [])
} finally {
  await browser.close()
}
