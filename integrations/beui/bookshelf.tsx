import { isPlainGenUiObject } from '@yitom/genui-core'
import type { GenUiRenderers } from '@yitom/genui-react'
import { Bookshelf, type BookshelfBook } from '@/components/motion/bookshelf'
import type { definitions } from './definitions'

const colors = ['#365949', '#794337', '#384c70', '#825623']

const Shelf: GenUiRenderers<typeof definitions>['Bookshelf'] = ({ props, runtime }) => {
  if (!props.books.length || props.books.length > 12) {
    return <span role="status">书架需要 1 至 12 本书</span>
  }
  const ids = new Set<string>()
  const books: BookshelfBook[] = []
  for (const item of props.books) {
    if (!isPlainGenUiObject(item) || typeof item.id !== 'string' || !item.id.trim() || ids.has(item.id)
      || typeof item.title !== 'string' || !item.title.trim()
      || (item.author !== undefined && typeof item.author !== 'string')) {
      return <span role="status">请检查书名、作者和书籍 ID 是否有效，ID 不能重复</span>
    }
    ids.add(item.id)
    // Do not forward model-supplied image URLs, colors or arbitrary component props.
    books.push({ id: item.id, title: item.title, author: item.author, color: colors[books.length % colors.length] })
  }
  const selected = runtime.state.selectedBook
  return (
    <div inert={Boolean(runtime.streaming || runtime.submitting)} className="min-w-0 overflow-x-clip">
      <Bookshelf books={books} height={220} sound={false} labels={{ label: '阅读书架' }}
        value={typeof selected === 'string' && ids.has(selected) ? selected : null}
        onValueChange={id => runtime.setField('selectedBook', id ?? '')} />
    </div>
  )
}
export default Shelf
