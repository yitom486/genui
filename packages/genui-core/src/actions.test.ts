import { expect, it, vi } from 'vitest'
import {
  buildGenUiActionsPrompt, createGenUiLibrary, normalizeGenUiSpec, prepareGenUiActions, type GenUiSpec,
} from './index.js'

const lookup = { type: 'query', toolName: 'lookup', args: { term: '{{term}}' }, resultKey: 'book' }
const save = { type: 'mutation', toolName: 'save', args: { id: '{{book.id}}', count: '{{total}}' }, resultKey: 'saved' }
function spec(actions: unknown, extra = {}): GenUiSpec {
  return { root: 'go', elements: { go: { type: 'Button', props: { actions, ...extra } } },
    state: { book: { id: 0 } }, computed: { total: 'book.id + 2' } }
}

it('recomputes between steps, preserves false and zero and stages one patch', async () => {
  const state = { term: '阅读' }
  const write = vi.fn(() => false)
  const plan = prepareGenUiActions(spec([lookup, save, { type: 'setState', patch: { flags: ['{{saved}}'] } }]), 'go', {
    queries: { lookup: ({ args }) => ({ id: 0, title: args.term }) }, mutations: { save: write },
  })
  if (!plan.ok) throw Error(plan.message)
  expect(write).not.toHaveBeenCalled()
  expect(plan.hasMutation).toBe(true)
  expect(await plan.run(state)).toEqual({ ok: true,
    patch: { book: { id: 0, title: '阅读' }, saved: false, flags: [false] } })
  expect(write).toHaveBeenCalledWith(expect.objectContaining({ args: { id: 0, count: 2 }, buttonId: 'go', stepIndex: 1 }))
  expect(state).toEqual({ term: '阅读' })
})

it.each([null, [], Array(9).fill(lookup), [lookup, { ...save, resultKey: '__proto__' }],
  [lookup, { ...save, type: 'delete' }], [lookup, { ...save, url: 'https://example.org' }],
  [{ ...lookup, args: [] }], [{ ...lookup, toolName: '{{name}}' }], [{ type: 'setState', patch: {} }],
].map(actions => ({ actions })))('reports malformed plans before dispatch', ({ actions }) => {
  const doc = spec(actions)
  expect(createGenUiLibrary({}).validate(doc)[0].path).toMatch(/^elements\.go\.props\.actions/)
  expect(prepareGenUiActions(doc, 'go')).toMatchObject({ ok: false })
})

it('checks the entire registry, action conflicts, inherited names and truncated arguments', () => {
  const tools = { queries: { lookup: vi.fn(), save: vi.fn() } }
  expect(prepareGenUiActions(spec([lookup, save]), 'go', tools).ok).toBe(false)
  expect(prepareGenUiActions(spec([lookup], { action: 'submit' }), 'go', tools).ok).toBe(false)
  expect(prepareGenUiActions(spec([{ ...lookup, toolName: 'toString' }]), 'go', tools).ok).toBe(false)
  const doc = spec([lookup])
  doc.truncations = [{ code: 'TEXT_TRUNCATED', path: 'elements.go.props.actions[0].args.term',
    limit: 8000, originalCount: 9000, retainedCount: 8000, message: 'too long' }]
  expect(prepareGenUiActions(doc, 'go', tools).ok).toBe(false)
  expect(tools.queries.lookup).not.toHaveBeenCalled()
})

it.each(['{{missing}}', '{{1 / 0}}', '{{broken', '字'.repeat(3000)])('rejects invalid or oversized input (%#)', async term => {
  const write = vi.fn()
  const plan = prepareGenUiActions(spec([{ ...save, args: { term } }]), 'go', { mutations: { save: write } })
  if (plan.ok) expect(await plan.run({})).toMatchObject({ ok: false, stepIndex: 0 })
  expect(write).not.toHaveBeenCalled()
})

it('never reinterprets tool output as templates and stops on cancellation', async () => {
  const write = vi.fn()
  const controller = new AbortController()
  const plan = prepareGenUiActions(spec([lookup, { ...save, args: { text: '{{book}}' }, resultKey: 'x' }]), 'go', {
    queries: { lookup: () => '{{secret}}' }, mutations: { save: write.mockReturnValue(true) },
  })
  if (!plan.ok) throw Error(plan.message)
  const state = { secret: 'sensitive', term: 'test' }
  const run = plan.run(state, controller.signal)
  controller.abort()
  expect(await run).toMatchObject({ ok: false })
  expect(write).not.toHaveBeenCalled()
  expect(await plan.run(state)).toMatchObject({ ok: true })
  expect(write).toHaveBeenCalledWith(expect.objectContaining({ args: { text: '{{secret}}' } }))
})

it('never runs a partially sanitized action or falls back to a legacy button', () => {
  const args = JSON.parse('{"constructor":1,"id":42}')
  const doc = normalizeGenUiSpec(spec([{ ...save, args }]))
  if (!doc.ok) throw Error(doc.error)
  expect(doc.value.elements.go.props).toHaveProperty('actions')
  expect(prepareGenUiActions(doc.value, 'go', { mutations: { save: vi.fn() } }).ok).toBe(false)
})

it('checks literal arguments in later steps before any mutation can run', () => {
  const plan = prepareGenUiActions(spec([save, { ...save, args: { id: '{{broken' } }]), 'go',
    { mutations: { save: vi.fn() } })
  expect(plan.ok).toBe(false)
})

it('warns about possible external changes without committing a partial patch or retrying', async () => {
  const save = vi.fn(() => true)
  const plan = prepareGenUiActions(spec([
    { type: 'mutation', toolName: 'save', resultKey: 'saved' },
    { type: 'setState', patch: { invalid: '{{missing}}' } },
    { type: 'mutation', toolName: 'save' },
  ]), 'go', { mutations: { save } })
  if (!plan.ok) throw Error(plan.message)
  const result = await plan.run({})
  expect(result).toMatchObject({ ok: false, stepIndex: 1, message: expect.stringContaining('核对') })
  expect(result).not.toHaveProperty('patch')
  expect(save).toHaveBeenCalledTimes(1)
})

it('snapshots nested arguments before dispatch and rechecks revoked tools', async () => {
  const args = { choice: { id: 1 } }
  const save = vi.fn()
  const tools = { mutations: { save } }
  const plan = prepareGenUiActions(spec([{ type: 'mutation', toolName: 'save', args }]), 'go', tools)
  if (!plan.ok) throw Error(plan.message)
  args.choice.id = 2
  expect(await plan.run({})).toEqual({ ok: true, patch: {} })
  expect(save.mock.calls[0][0].args.choice.id).toBe(1)
  Reflect.deleteProperty(tools.mutations, 'save')
  expect(await plan.run({})).toMatchObject({ ok: false })
  expect(save).toHaveBeenCalledTimes(1)
})

it('rejects oversized tool data before binding it to a write', async () => {
  const write = vi.fn()
  const plan = prepareGenUiActions(spec([lookup, save]), 'go', {
    queries: { lookup: () => ({ id: '书'.repeat(3000) }) }, mutations: { save: write },
  })
  if (!plan.ok) throw Error(plan.message)
  expect(await plan.run({ term: 'title' })).toMatchObject({ ok: false, stepIndex: 0 })
  expect(write).not.toHaveBeenCalled()
})

it('only advertises explicitly registered tools in the opt-in prompt', () => {
  expect(buildGenUiActionsPrompt({})).toBe('')
  const prompt = buildGenUiActionsPrompt({ queries: { lookup: vi.fn(), 'bad name': vi.fn() }, mutations: { save: vi.fn() } })
  expect(prompt).toContain('lookup')
  expect(prompt).toContain('save')
  expect(prompt).not.toContain('bad name')
})
