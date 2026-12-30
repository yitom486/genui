import { createGenUiCatalog, DEFAULT_GEN_UI_CATALOG, GenUI, type GenUIProps } from '@yitom/genui-react'
import { readingLibrary, readingSource } from './library.js'

const Metric = DEFAULT_GEN_UI_CATALOG.Metric

const catalog = createGenUiCatalog(readingLibrary, {
  ReadingTime: ({ props, ...context }) => {
    const { remaining, weekly } = props
    const value = weekly > 0 && remaining >= 0 ? Math.ceil(remaining / weekly) + ' 周' : '请检查阅读计划'
    return <Metric {...context} props={{ label: '预计读完', value, hint: '每周 ' + weekly + ' 页' }} />
  },
})

type ReadingPlanProps = Pick<GenUIProps, 'streaming' | 'onStateChange' | 'onParseResult' | 'className' | 'bare'> & { source?: string }

export function ReadingPlan({ source = readingSource, ...props }: ReadingPlanProps = {}) {
  return <GenUI cardId="reading" catalog={catalog} source={source} {...props} />
}
