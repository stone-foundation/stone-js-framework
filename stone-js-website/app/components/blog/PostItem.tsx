import { JSX, ReactNode } from 'react'
import type { LinkComponent } from '../types'
import { TagList } from './TagList'

export interface PostItemProps {
  /** Where the article is. */
  to: string
  /** The line above the title: date and author. */
  meta: ReactNode
  title: string
  excerpt: string
  tags: string[]
  link: LinkComponent
}

/** One article in the list of the blog: a whole-card link with its date, title, excerpt and tags. */
export function PostItem ({ to, meta, title, excerpt, tags, link: Link }: PostItemProps): JSX.Element {
  return (
    <Link to={to} className='blog-item'>
      <p className='blog-item-meta'>{meta}</p>
      <h2 className='blog-item-title'>{title}</h2>
      <p className='blog-item-excerpt'>{excerpt}</p>
      <TagList tags={tags} className='blog-item-tags' />
    </Link>
  )
}
