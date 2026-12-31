import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const dir = process.argv[2]
const files = readdirSync(dir)
const executablePath = process.env.CHROME_BIN || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined)
const browser = await chromium.launch({ executablePath, chromiumSandbox: !process.env.CI })
try {
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 390, height: 840 } })
  page.setDefaultTimeout(5000)
  const errors = []
  const requested = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    const name = url.pathname.slice(1)
    if (url.origin !== 'http://genui.test' || !files.includes(name)) return route.abort()
    requested.push(name)
    return route.fulfill({ path: join(dir, name) })
  })
  const chunks = () => requested.filter(name => /^(bookshelf|star-rating)-.*\.js$/.test(name))
    .map(name => name.slice(0, name.lastIndexOf('-')))
  await page.goto('http://genui.test/index.html')
  const toggle = page.getByRole('switch')
  const book = page.getByRole('button', { name: '海边来信' })
  await toggle.waitFor()
  assert.deepEqual(chunks(), [])
  await toggle.click()
  await book.waitFor()
  assert.deepEqual(chunks(), ['bookshelf'])
  await book.click()
  const fourth = page.getByRole('radio').nth(3)
  await fourth.click()
  await page.getByText('书单评分 4 / 5').waitFor()
  assert.deepEqual(chunks(), ['bookshelf', 'star-rating'])
  await book.press('Escape')
  await fourth.waitFor({ state: 'hidden' })
  await book.click()
  await fourth.waitFor()
  assert.equal(await fourth.getAttribute('aria-checked'), 'true')
  assert.deepEqual(chunks(), ['bookshelf', 'star-rating'])
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 840 })
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    assert.equal(await book.getAttribute('aria-pressed'), 'true')
    await fourth.press('ArrowRight')
    await page.getByText('书单评分 5 / 5').waitFor()
    await page.getByRole('radio').last().press('ArrowLeft')
    await page.getByText('书单评分 4 / 5').waitFor()
  }
  assert.deepEqual(errors, [])
  console.log('BeUI browser OK: no initial extension requests → bookshelf → star-rating, state retained')
} finally {
  await browser.close()
}
