import { JSX, ReactNode } from 'react'

/** The title block of an article: an eyebrow naming its section, the h1, and an optional action beside the eyebrow (a link to another form of the page). */
export function ArticleTop ({ eyebrow, title, action }: { eyebrow: string, title: string, action?: ReactNode }): JSX.Element {
  return (
    <header className='doc-top'>
      <div className='doc-top-row'>
        <p className='doc-eyebrow'>{eyebrow}</p>
        {action}
      </div>
      <h1 className='doc-h1'>{title}</h1>
    </header>
  )
}
