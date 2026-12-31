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
  const metric = preview.getByTestId('gen-ui-metric')
  const broken = '{"type":"Metric","props":{"label":"订单","value":39}'
  await input.fill(broken)
  await metric.getByText('39', { exact: true }).waitFor()
  await page.getByText(/已修复 line:1/).waitFor()
  assert.equal(await input.inputValue(), broken)
  assert.equal(await page.getByText('请检查输入是否为完整的 JSON 或 JSONL。').count(), 0)
  await button('自动修复 · 开').click()
  await preview.getByTestId('gen-ui-inline-error').waitFor()
  await button('自动修复 · 关').click()
  const total = { type: 'Metric', props: { label: '订单合计', value: 53,
    aggregate: { source: 'plot', op: 'sum', key: 'n' } } }
  const orders = n => JSON.stringify({ type: 'Chart', id: 'plot', props: {
    chartType: 'bar', xKey: 'day', yKey: 'n', data: [{ day: 'D1', n: 13 }, { day: 'D2', n }],
  } }) + '\n' + JSON.stringify(total)
  await input.fill(orders(26))
  await metric.getByText('39', { exact: true }).waitFor()
  await metric.getByText(/与明细不一致/).waitFor()
  await input.fill(orders(40))
  await metric.getByText('53', { exact: true }).waitFor()
  assert.equal(await metric.getByText(/与明细不一致/).count(), 0)
  await input.fill('["Text",{"content":"紧凑行预览"}]')
  await preview.getByText('紧凑行预览', { exact: true }).waitFor()
  await input.fill('["Metric",{"label":"修复后合计","value":47}')
  await metric.getByText('47', { exact: true }).waitFor()
  await page.getByText(/右方括号/).waitFor()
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
    const names = [ ...GEN_UI_BUILTIN_TYPES, 'dashboard', 'comparison', 'guide', 'form', 'actions', 'inventory' ]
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
      if (name === 'inventory') {
        const advice = preview.getByTestId('gen-ui-button')
        await preview.getByText('总馆可借 3 本').waitFor()
        await advice.click()
        await preview.getByText('可直接到馆借阅').waitFor()
        await preview.getByRole('switch').click()
        await preview.getByText('东馆可借 0 本').waitFor()
        assert.equal(await preview.getByText('可直接到馆借阅').count(), 0)
        await advice.click()
        await preview.getByText('暂无余书，建议预约').waitFor()
        if (width === 1366) {
          const last = await preview.getByText(/^上次查询 /).innerText()
          await preview.getByText(last, { exact: true }).waitFor({ state: 'hidden' })
          await preview.getByText(/^上次查询 .*:/).waitFor()
        }
      }
      if (name === 'actions') {
        await preview.getByText('尚未保存').waitFor()
        const run = preview.getByTestId('gen-ui-button')
        await run.click()
        await preview.getByText('模拟保存成功，预计 12 天读完').waitFor()
        await preview.getByRole('slider').press('ArrowRight')
        await run.click()
        await preview.getByText('模拟保存成功，预计 10 天读完').waitFor()
      }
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
