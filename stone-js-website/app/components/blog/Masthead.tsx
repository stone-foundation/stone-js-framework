import { JSX, ReactNode } from 'react'

export interface MastheadProps {
  /** The way back to the list: a link, drawn by the caller (the router's). */
  back: ReactNode
  title: string
  /** The publication day: the machine-readable form and the text shown. */
  date: { iso: string, text: string }
  author: string
  /** The tag row, when the article has tags. */
  tags?: ReactNode
}

/** The head of an article: a way back, the title, the date and the author, then the tags. */
export function Masthead ({ back, title, date, author, tags }: MastheadProps): JSX.Element {
  return (
    <>
      {back}
      <header className='article-head'>
        <h1 className='article-title'>{title}</h1>
        <p className='article-meta'>
          <time dateTime={date.iso}>{date.text}</time>
          <span className='article-dot'>·</span>{author}
        </p>
        {tags}
      </header>
    </>
  )
}
