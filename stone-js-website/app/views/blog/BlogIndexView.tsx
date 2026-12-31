import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import { calendarDate } from '../../lib/dates'
import { SectionHero } from '../../components/ui/SectionHero'
import { PostItem } from '../../components/blog/PostItem'
import { InternalLink } from '../common/Tx'
import type { BlogPostSummary } from '../../contracts/content/blog'

/** The blog's front page: an introduction, then the published articles, newest first. */
export function BlogIndexView ({ posts }: { posts: BlogPostSummary[] }): JSX.Element {
  const t = useT('blog')
  return (
    <div className='wrap st-wrap'>
      <SectionHero eyebrow={t('hero.eyebrow')} title={t('hero.title')} lede={t('hero.lede')} />
      <div className='blog-list'>
        {posts.map((post) => (
          <PostItem
            key={post.slug}
            to={`/blog/${post.slug}`}
            meta={t('index.meta', { date: calendarDate(t, post.date, 'short'), author: post.author })}
            title={post.title}
            excerpt={post.excerpt}
            tags={post.tags}
            link={InternalLink}
          />
        ))}
      </div>
    </div>
  )
}
