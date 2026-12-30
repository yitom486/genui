import { createGenUiLibrary } from '@yitom/genui-core'

// Import this file on the server for readingLibrary.inlinePrompt or .toolDescription.
export const readingLibrary = createGenUiLibrary({
  ReadingTime: {
    description: '根据剩余页数和每周阅读量，估算读完所需的周数',
    props: {
      remaining: { type: 'number' },
      weekly: { type: 'number' },
    },
  },
})

export const remaining = 300
export const defaultPages = 15
export const title = '还有 ' + remaining + ' 页，多久能读完？'

export const readingSource = [
  { meta: { title } },
  { computed: { weekly: 'pages * (weekends ? 7 : 5)' } },
  { type: 'Slider', props: { id: 'pages', label: '每天阅读', min: 5, max: 60, step: 5, unit: ' 页', defaultValue: defaultPages } },
  { type: 'Switch', props: { id: 'weekends', label: '周末也读书', defaultValue: false } },
  { type: 'ReadingTime', props: { remaining, weekly: '{{weekly}}' } },
].map(row => JSON.stringify(row)).join('\n')
