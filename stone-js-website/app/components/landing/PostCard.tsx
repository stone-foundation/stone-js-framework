import { JSX, ReactNode } from 'react'

/** A wrapping row of cards. */
export function CardGrid ({ children }: { children: ReactNode }): JSX.Element {
  return <div style={{ marginTop: '44px', display: 'flex', flexWrap: 'wrap', gap: '16px' }}>{children}</div>
}

export interface PostCardProps {
  href: string
  /** The illustration at the top. */
  cover: ReactNode
  /** The date and the author, as one line. */
  meta: ReactNode
  title: ReactNode
  excerpt: ReactNode
  /** The subjects it touches, as one line. */
  tags: ReactNode
}

/** An article as a card: a cover, a byline, a title, a few lines, and its subjects. */
export function PostCard ({ href, cover, meta, title, excerpt, tags }: PostCardProps): JSX.Element {
  return (
    <a className='card' href={href} style={{ flex: '1 1 250px', minWidth: '0', display: 'block', overflow: 'hidden', background: 'var(--fonte)' }}>
      {cover}
      <div style={{ padding: '22px 24px 26px' }}>
        <p className='m' style={{ margin: '0', fontSize: '12px', color: 'var(--gres)' }}>{meta}</p>
        <h3 className='d' style={{ margin: '10px 0 0', fontSize: '19px', fontWeight: '600', lineHeight: '1.3' }}>{title}</h3>
        <p style={{ margin: '10px 0 0', fontSize: '14px', color: 'var(--gres)' }}>{excerpt}</p>
        <p className='m' style={{ margin: '14px 0 0', fontSize: '11px', letterSpacing: '.08em', color: 'var(--cuivret)' }}>{tags}</p>
      </div>
    </a>
  )
}
