import { afterEach, expect, it, vi } from 'vitest'
import { releaseVersion, waitForPackage } from './packages.js'

afterEach(() => { vi.useRealTimers() })

it('waits for a release that takes more than a minute to propagate', async () => {
  vi.useFakeTimers()
  const start = Date.now()
  const pending = waitForPackage('core', async () => Date.now() >= start + 90_000)
  const check = expect(pending).resolves.toBeUndefined()
  await vi.advanceTimersByTimeAsync(90_000)
  await check
})

it('stops after ten minutes and never treats registry errors as missing packages', async () => {
  vi.useFakeTimers()
  const pending = waitForPackage('react', async () => false)
  const check = expect(pending).rejects.toThrow('not yet visible: react')
  await vi.advanceTimersByTimeAsync(600_000)
  await check
  await expect(waitForPackage('core', async () => { throw new Error('conflict') })).rejects.toThrow('conflict')
})

it('accepts a matching stable release', () => {
  expect(releaseVersion('0.1.0', '0.1.0', '^0.1.0', '0.1.0')).toBe('0.1.0')
})

it('rejects mismatched groups, dependencies and stale requests', () => {
  expect(() => releaseVersion('0.1.0', '0.2.0', '^0.1.0')).toThrow()
  expect(() => releaseVersion('0.1.0', '0.1.0', '^0.0.1')).toThrow()
  expect(() => releaseVersion('0.1.0', '0.1.0', '^0.1.0', '0.1.1')).toThrow()
})
