import { Bookshelf } from './bookshelf.js'
import { Report } from './report.js'
import { createRoot } from 'react-dom/client'
import { Preview } from './preview.js'

const root = document.getElementById('root')
if (root) {
  const Demo = root.dataset.demo === 'bookshelf' ? Bookshelf : root.dataset.demo === 'report' ? Report : Preview
  createRoot(root).render(<Demo />)
}
