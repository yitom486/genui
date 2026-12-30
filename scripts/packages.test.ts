import { expect, it } from 'vitest'
import { releaseVersion } from './packages.js'

it('accepts a matching stable release', () => {
  expect(releaseVersion('0.1.0', '0.1.0', '^0.1.0', '0.1.0')).toBe('0.1.0')
})

it('rejects mismatched groups, dependencies and stale requests', () => {
  expect(() => releaseVersion('0.1.0', '0.2.0', '^0.1.0')).toThrow()
  expect(() => releaseVersion('0.1.0', '0.1.0', '^0.0.1')).toThrow()
  expect(() => releaseVersion('0.1.0', '0.1.0', '^0.1.0', '0.1.1')).toThrow()
})
