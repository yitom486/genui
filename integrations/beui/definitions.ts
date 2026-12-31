import { createGenUiLibrary, selectGenUiDefinitions, type GenUiDefinitions } from '@yitom/genui-core'

export const definitions = {
  Bookshelf: {
    description: '书架，books 为 1–12 本书，每项含唯一字符串 id、title 和可选字符串 author。展开时写入 selectedBook，收起时清空。',
    props: { books: { type: 'array' } },
  },
  StarRating: {
    description: '对整份书单评分，点击后写入 rating（1–5），可用 readOnly 只读展示。',
    props: { readOnly: { type: 'boolean', optional: true } },
  },
} as const satisfies GenUiDefinitions

// This module can also run on the server without React, BeUI or Motion.
export const library = createGenUiLibrary(selectGenUiDefinitions(definitions, ['Bookshelf', 'StarRating']))
