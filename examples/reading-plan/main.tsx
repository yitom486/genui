import { Report } from './report.js'
import { createRoot } from 'react-dom/client'
import { Preview } from './preview.js'

const root = document.getElementById('root')
if (root) createRoot(root).render(root.hasAttribute('data-report') ? <Report /> : <Preview />)
