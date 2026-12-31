import { JSX } from 'react'

export interface TagListProps {
  tags: string[]
  /** The row's class: the masthead of an article and an item of the list lay their tags out differently. */
  className: string
}

/** A row of tags. Nothing is drawn for an article without tags. */
export function TagList ({ tags, className }: TagListProps): JSX.Element | null {
  if (tags.length === 0) return null
  return <div className={className}>{tags.map((tag) => <span key={tag} className='article-tag'>{tag}</span>)}</div>
}
