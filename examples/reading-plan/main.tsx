import { Playground } from './playground.js'
import { Studio } from './studio.js'
import { Bookshelf } from './bookshelf.js'
import { Report } from './report.js'
import { createRoot } from 'react-dom/client'
import { Preview } from './preview.js'

const root = document.getElementById('root')
if (root) {
  const demos = new Map([['playground', Playground], ['studio', Studio], ['bookshelf', Bookshelf], ['report', Report]])
  const Demo = demos.get(root.dataset.demo ?? '') ?? Preview
  createRoot(root).render(<Demo />)
}
