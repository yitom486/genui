import { createRoot } from 'react-dom/client'
import { createLazyGenUiCatalog, GenUI, GenUiTheme } from '@yitom/genui-react'
import { library } from './definitions'

const loaders = {
  Bookshelf: () => import('./bookshelf'),
  StarRating: () => import('./star-rating'),
}
const { catalog } = createLazyGenUiCatalog(library, loaders)
const withRating = Object.hasOwn(catalog, 'StarRating')

const source = [
  { state: { selectedBook: '', rating: 0 } },
  { type: 'Switch', props: { id: 'showShelf', label: '展开阅读书架', defaultValue: false } },
  { type: 'Bookshelf', visibleWhen: 'showShelf', props: { books: [
    { id: '山', title: '山居笔记' }, { id: '海', title: '海边来信' }, { id: '风', title: '风的方向' },
  ] } },
  ...(withRating ? [
    { type: 'Text', visibleWhen: 'showShelf && selectedBook != ""', props: { content: '书单评分 {{rating}} / 5' } },
    { type: 'StarRating', visibleWhen: 'showShelf && selectedBook != ""' },
  ] : []),
].map(row => JSON.stringify(row)).join('\n')

createRoot(document.getElementById('root')!).render(
  <GenUiTheme palette="forest">
    <main className="mx-auto max-w-xl space-y-3 p-4">
      <h1 className="text-lg font-semibold">周末书单</h1>
      <p className="text-sm text-muted-foreground">展开书架，选一本书查看封面{withRating && '，再为这份书单评分'}。</p>
      <GenUI bare source={source} catalog={catalog} />
    </main>
  </GenUiTheme>,
)
