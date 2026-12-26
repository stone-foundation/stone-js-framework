import { JSX } from 'react'

/** The title block of an article: an eyebrow naming its section and the h1. */
export function ArticleTop ({ eyebrow, title }: { eyebrow: string, title: string }): JSX.Element {
  return (
    <header className='doc-top'>
      <p className='doc-eyebrow'>{eyebrow}</p>
      <h1 className='doc-h1'>{title}</h1>
    </header>
  )
}
