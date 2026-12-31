import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { GenUI } from '@yitom/genui-react'

const root = createRoot(document.querySelector('main'))
window.preview = ([source, streaming]) => {
  root.render(createElement(GenUI, { source, streaming, bare: true }))
}
