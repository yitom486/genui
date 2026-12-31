import { afterEach, expect, it, vi } from 'vitest'
import {
  createGenUiLibrary, GenUiQueryCache, prepareGenUiActions, prepareGenUiDataSource,
  type GenUiTools, type GenUiSpec,
} from './index.js'

afterEach(() => vi.useRealTimers())

const read = { type: 'query', toolName: 'stock', args: { id: '{{id}}' }, resultKey: 'book' }
const write = { type: 'mutation', toolName: 'reserve', args: { id: '{{book.id}}' } }
function spec(actions: unknown[]): GenUiSpec {
  return { root: 'go', elements: { go: { type: 'Button', props: { actions } } } }
}
function prepare(tools: GenUiTools, steps: unknown[] = [read]) {
  const plan = prepareGenUiActions(spec(steps), 'go', tools)
  if (!plan.ok) throw Error(plan.message)
  return plan
}

it('branches on a prior query, skipping argument resolution and effects in the inactive branch', async () => {
  const reserve = vi.fn()
  const plan = prepare({ queries: { stock: ({ args }) => ({ id: args.id, left: args.id }) }, mutations: { reserve } }, [
    read, { ...write, when: 'book.left > 0' },
    { type: 'setState', when: '{{book.left == 0}}', patch: { status: 'empty' } },
    { ...read, when: 'false', args: { id: '{{missing}}' } },
  ])
  expect(await plan.run({ id: 0 })).toMatchObject({ ok: true, skipped: 'mutations', patch: { status: 'empty' } })
  expect(reserve).not.toHaveBeenCalled()
  expect(await plan.run({ id: 1 })).toEqual({ ok: true, patch: { book: { id: 1, left: 1 } } })
  expect(reserve).toHaveBeenCalledTimes(1)
})

it.each([null, '', 1, '{{oops', 'a >', 'a'.repeat(1201)])('rejects malformed conditions before the first step (%#)', when => {
  const doc = spec([write, { ...read, when }])
  expect(createGenUiLibrary({}).validate(doc)[0].path).toBe('elements.go.props.actions[1].when')
})

it.each(['missing', '1 / 0', '1', '"false"'])('requires a boolean guard (%s)', async when => {
  const reserve = vi.fn()
  const plan = prepare({ mutations: { reserve } }, [{ ...write, when, args: {} }])
  expect(await plan.run({})).toMatchObject({ ok: false, stepIndex: 0 })
  expect(reserve).not.toHaveBeenCalled()
})

it('isolates cached values by handler, resolved arguments and lifetime, with bounded LRU eviction', async () => {
  vi.useFakeTimers()
  const stock = vi.fn(() => ({ left: 0 }))
  const queryCache = new GenUiQueryCache(1000, 2)
  const tools = { queryCache, queries: { stock } }
  const plan = prepare(tools)
  const first = await plan.run({ id: 1 })
  if (!first.ok) throw Error()
  Object.assign(first.patch.book as object, { left: 42 })
  await plan.run({ id: 2 })
  expect(await prepare(tools).run({ id: 1 })).toMatchObject({ patch: { book: { left: 0 } } })
  await plan.run({ id: 3 })
  await plan.run({ id: 2 })
  expect(stock).toHaveBeenCalledTimes(4)
  vi.advanceTimersByTime(1000)
  await plan.run({ id: 2 })
  expect(stock).toHaveBeenCalledTimes(5)
  tools.queries.stock = vi.fn(() => ({ left: 4 }))
  expect(await plan.run({ id: 2 })).toMatchObject({ patch: { book: { left: 4 } } })
  queryCache.clear()
  await plan.run({ id: 2 })
  expect(tools.queries.stock).toHaveBeenCalledTimes(2)
})

it('coalesces identical reads without letting one consumer cancel another', async () => {
  const pending = Promise.withResolvers<number>()
  const stock = vi.fn(() => pending.promise)
  const plan = prepare({ queries: { stock }, queryCache: new GenUiQueryCache(2000) })
  const controller = new AbortController()
  const first = plan.run({ id: 1 }, controller.signal)
  const next = plan.run({ id: 1 })
  controller.abort()
  pending.resolve(0)
  expect(await first).toMatchObject({ ok: false })
  expect(await next).toEqual({ ok: true, patch: { book: 0 } })
  expect(stock).toHaveBeenCalledTimes(1)
})

it('never caches failures or reads used by writes, and invalidates even after uncertain writes', async () => {
  const stock = vi.fn().mockRejectedValueOnce(Error()).mockResolvedValue({ id: 1 })
  const tools = { queryCache: new GenUiQueryCache(5000), queries: { stock }, mutations: { reserve: () => { throw Error() } } }
  const plan = prepare(tools)
  expect(await plan.run({ id: 1 })).toMatchObject({ ok: false })
  await plan.run({ id: 1 })
  await plan.run({ id: 1 })
  expect(stock).toHaveBeenCalledTimes(2)
  expect(await prepare(tools, [read, write]).run({ id: 1 })).toMatchObject({ ok: false, stepIndex: 1 })
  await plan.run({ id: 1 })
  expect(stock).toHaveBeenCalledTimes(4)
})

it('discards late completions after the last reader leaves or the host clears the session', async () => {
  const pending = Promise.withResolvers<number>()
  const newer = Promise.withResolvers<number>()
  const stock = vi.fn().mockReturnValueOnce(pending.promise).mockReturnValueOnce(newer.promise).mockReturnValue(3)
  const queryCache = new GenUiQueryCache(2000)
  const plan = prepare({ queries: { stock }, queryCache })
  const controller = new AbortController()
  const first = plan.run({ id: 1 }, controller.signal)
  controller.abort()
  expect(stock.mock.calls[0][0].signal.aborted).toBe(true)
  expect(await first).toMatchObject({ ok: false })
  const second = plan.run({ id: 1 })
  queryCache.clear()
  expect(await second).toMatchObject({ ok: false })
  expect(stock.mock.calls[1][0].signal.aborted).toBe(true)
  expect(await plan.run({ id: 1 })).toMatchObject({ patch: { book: 3 } })
  pending.resolve(1)
  newer.resolve(2)
  await Promise.all([pending.promise, newer.promise])
  expect(await plan.run({ id: 1 })).toMatchObject({ patch: { book: 3 } })
  expect(stock).toHaveBeenCalledTimes(3)
})

it('restricts host data sources to read tools and validates refresh intervals before loading', () => {
  const source = { toolName: 'stock', resultKey: 'inventory' }
  const tools = { queries: { stock: vi.fn() }, mutations: { reserve: vi.fn() } }
  for (const invalid of [{ toolName: 'reserve' }, { resultKey: 'constructor' }, { refreshMs: 1 },
    { refreshMs: Infinity }, { args: { id: '{{missing}}' } }]) {
    expect(prepareGenUiDataSource({ ...source, ...invalid }, tools, {}, 'card').ok).toBe(false)
  }
  expect(tools.queries.stock).not.toHaveBeenCalled()
  expect(tools.mutations.reserve).not.toHaveBeenCalled()
})
