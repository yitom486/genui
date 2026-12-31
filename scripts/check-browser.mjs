import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'

const executablePath = process.env.CHROME_BIN || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined)
const browser = await chromium.launch({ executablePath, chromiumSandbox: !process.env.CI })
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  page.setDefaultTimeout(6000)
  const button = name => page.getByRole('button', { name, exact: true })
  const visible = text => page.getByText(text, { exact: true }).first().waitFor()
  const rows = page.locator('tbody tr')
  for (const demo of ['index', 'report', 'bookshelf', 'studio']) {
    await page.goto(new URL('../examples/reading-plan/dist/' + demo + '.html', import.meta.url).href)
    await page.locator('main').waitFor()
    for (const width of [320, 390, 768, 1366]) {
      await page.setViewportSize({ width, height: 900 })
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, demo + ' overflow at ' + width)
    }
    if (demo === 'index') {
      await visible('4 周')
      const weekends = page.getByRole('switch')
      await weekends.click()
      await visible('3 周')
      await button('查看 JSONL').click()
      await button('插入错误行').click()
      await visible(/^第 4 行 ·/)
      await button('移除错误行').click()
      await visible('3 周')
      assert.equal(await weekends.getAttribute('aria-checked'), 'true')
      await button('重播生成过程').click()
      await page.locator('[data-gen-ui-streaming][inert] [role=switch]').first().waitFor()
      await button('重播生成过程').waitFor()
      assert.equal(await weekends.isEnabled(), true)
      await visible('4 周')
      await weekends.click()
      await visible('3 周')
    } else if (demo === 'report') {
      const quarter = page.getByRole('group', { name: /各季度/ }).getByRole('button').first()
      await quarter.press('Home')
      await visible('3 / 12 条')
      assert.equal(await rows.count(), 3)
      await quarter.press('Escape')
      await visible('12 / 12 条')
    } else if (demo === 'bookshelf') {
      await button('页数').click()
      await button('下一页').click()
      assert.equal(await rows.count(), 2)
      await page.getByRole('tab', { name: '本周计划' }).click()
      await button('保存本周计划').click()
      await visible('至少选择 1 项')
      await page.getByRole('checkbox').first().check()
      await button('保存本周计划').click()
      await visible(/已保存的计划/)
      await page.getByRole('tab', { name: '书目' }).click()
      assert.equal(await rows.count(), 2)
      assert.equal(await page.locator('th[aria-sort]').count(), 1)
    } else {
      await button('查看原始效果').click()
      await button('应用修复').click()
      await button('查看原始效果').waitFor()
      await button('工具调用').click()
      for (const task of ['方案对比', '交互表单', '步骤指南', '数据看板']) {
        await button(task).click()
        assert.equal(await button(task).getAttribute('aria-pressed'), 'true')
        assert.ok(await page.locator('[data-gen-ui-fields]').innerText())
      }
    }
    assert.deepEqual(errors, [])
    console.log(demo + ' OK')
  }
} finally {
  await browser.close()
}
