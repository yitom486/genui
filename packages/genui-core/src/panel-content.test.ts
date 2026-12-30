import { expect, it } from 'vitest'
import { applyGenUiPatch, createGenUiLibrary, createGenUiStreamParser, normalizeGenUiSpec, parseGenUiStream } from './index.js'

const panel = (type: string, field: string) => ({
  id: 'root', type, props: { [field]: [
    { id: 'a', title: '概览', content: '概览正文' },
    { id: 'b', title: '明细', content: { id: 'm', type: 'Metric', props: { label: '数量', value: 0 } } },
    { id: 'c', title: '详情', content: [{ type: 'Text', props: { content: '甲' } }, { type: 'Text', props: { content: '乙' } }] },
  ] },
})
it.each([['Tabs','tabs'], ['Accordion','items'], ['Stepper','steps']] as const)(
  'normalizes %s inline content once and preserves position', (type, field) => {
    const result = normalizeGenUiSpec(panel(type, field))
    if (!result.ok) throw new Error(result.error)
    const { elements } = result.value
    const ids = elements.root!.children!
    expect(ids).toHaveLength(3)
    expect(elements[ids[1]!]!.props?.value).toBe(0)
    expect(elements[ids[2]!]!.children).toHaveLength(2)
    expect(JSON.stringify(elements.root!.props)).not.toContain('"type":"Metric"')
    const second = normalizeGenUiSpec(result.value)
    expect(second.ok && second.value).toEqual(result.value)
  })

it('keeps explicit children authoritative, including empty children', () => {
  for (const children of [[], [{ type: 'Metric' }]]) {
    const result = normalizeGenUiSpec({ ...panel('Tabs','tabs'), children })
    if (!result.ok) throw new Error(result.error)
    expect(Object.keys(result.value.elements)).toHaveLength(1 + children.length)
    expect(result.value.elements.root!.props?.tabs).toEqual([
      { id: 'a', label: '概览', title: '概览' }, { id: 'b', label: '明细', title: '明细' }, { id: 'c', label: '详情', title: '详情' },
    ])
  }
})

it('prunes replaced panels and discards partial children of invalid stream lines', () => {
  const parser = createGenUiStreamParser()
  const first = JSON.stringify(panel('Tabs','tabs')) + '\n'
  expect(parser.push(first).spec?.elements.m?.type).toBe('Metric')
  const bad = JSON.stringify({ type:'Tabs', id:'broken', props:{ tabs:[
    { label:'1',content:{type:'Metric',id:'leak'} }, { label:'2',content:{type:'constructor'} },
  ] } }) + '\n'
  const result = parser.push(bad)
  expect(result.spec?.elements.leak).toBeUndefined()
  expect(result.spec?.elements.m?.type).toBe('Metric')
  expect(result.diagnostics.length).toBeGreaterThan(0)
  const last = JSON.stringify({ id:'root',type:'Text',props:{content:'结束'} })
  expect(Object.keys(parser.finish(last).spec!.elements)).toEqual(['root'])
})

it('explains invalid layout proportions and data without failing sibling components', () => {
  const library = createGenUiLibrary({})
  const { spec } = parseGenUiStream([
    '{"id":"layout","type":"Grid","props":{"columns":3,"spans":[4,1]},"children":["a","b"]}',
    '{"id":"a","type":"Metric","props":{"sparkline":[null,"?"]}}',
    '{"id":"b","type":"Tabs","props":{"tabs":["甲","乙"]},"children":["c"]}',
    '{"id":"c","type":"Text","props":{"content":"保留"}}',
  ].join('\n'), { closed:true })
  expect(library.validate(spec!).map(x => x.path)).toEqual([
    'elements.layout.props.spans[0]', 'elements.a.props.sparkline', 'elements.b.children',
  ])
  for (const prompt of [library.inlinePrompt, library.toolDescription]) {
    expect(prompt).toContain('spans')
    expect(prompt).toContain('sparkline')
    expect(prompt).toContain('content')
  }
})

it('keeps text arrays as literal text, warns about untyped content and preserves neighboring panels', () => {
  const result = normalizeGenUiSpec({ type: 'Tabs', props: { tabs: [
    { label: '图表', content: { data: [] } },
    { label: '注释', content: ['第一行', { type: 'Text', props: { content: '第二行' } }] },
  ] } })
  if (!result.ok) throw new Error(result.error)
  const { elements } = result.value
  const second = elements[elements.root!.children![1]!]!
  expect(elements[second.children![0]!]!.props?.content).toBe('第一行')
  expect(elements[second.children![1]!]!.props?.content).toBe('第二行')
  expect(result.warnings?.some(d => d.path.endsWith('tabs[0].content') && d.hint)).toBe(true)
})

it('flags duplicate tab IDs and grids with invalid column counts, but accepts numeric strings', () => {
  const result = normalizeGenUiSpec({ type:'Grid',props:{ columns:'3', spans:[2,1] },children:[
    { id:'tabs',type:'Tabs',props:{tabs:[
      {id:'a',label:'A',content:'A'}, {id:'a',label:'B',content:'B'},
    ]} },
    { id:'bad',type:'Grid',props:{columns:0} },
  ] })
  if (!result.ok) throw new Error(result.error)
  expect(createGenUiLibrary({}).validate(result.value).map(d => d.path)).toEqual([
    'elements.tabs.props.tabs[1].id', 'elements.bad.props.columns',
  ])
})

it('keeps inline panels equivalent to explicit children across partial buffers and batch updates', () => {
  const parser = createGenUiStreamParser()
  const full = [
    JSON.stringify(panel('Tabs','tabs')),
    JSON.stringify({ id:'root',type:'Tabs',props:{ tabs:[
      { id:'m', label:'面板', content: { type:'Stack', children:['page'] } },
    ] } }),
    '{"id":"page","type":"Text","props":{"content":"页码"}}',
  ].join('\n')
  for (let i = 1; i < full.length; i += 5) {
    const input = full.slice(0,i)
    expect(parser.update(input)).toEqual(parseGenUiStream(input,{closed:false}))
  }
  const final = parser.update(full, { closed: true })
  expect(final).toEqual(parseGenUiStream(full,{closed:true}))
  expect(createGenUiLibrary({}).validate(final.spec!)).toEqual([])
})

it.each([
  ['Tabs', 'tabs', [{ id:'a' }, { id:'b' }, { id:'c' }]],
  ['Accordion', 'items', [{ title:'a' }, { title:'b' }, { title:'c' }]],
  ['Stepper', 'steps', [{ title:'a' }, { title:'b' }, { title:'c' }]],
  ['Grid', 'spans', [1, 2, 3]],
] as const)('keeps %s metadata aligned when the middle child is removed', (type, field, values) => {
  const start = [
    JSON.stringify({ id:'root',type,props: { [field]:values },children:['a','b','c'] }),
    ...['a','b','c'].map(id => JSON.stringify({ id,type:'Text',props:{content:id} })),
  ].join('\n') + '\n'
  const parser = createGenUiStreamParser()
  const base = parser.push(start).spec!
  const patch = applyGenUiPatch(base, { removeElements:['b'] })
  if (!patch.ok) throw new Error(patch.error)
  const streamed = parser.finish('{"op":"remove","id":"b"}').spec!
  expect(base.elements.root!.props?.[field]).toEqual(values)
  expect(streamed).toEqual(patch.value)
  expect(streamed.elements.root!.children).toEqual(['a','c'])
  expect(streamed.elements.root!.props?.[field]).toEqual([values[0],values[2]])
})
