import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import { calendarDate } from '../../lib/dates'
import { CommandLine } from '../../components/starters/CommandLine'
import { Lead } from '../../components/content/Lead'
import { Masthead } from '../../components/blog/Masthead'
import { StarterAside } from '../../components/blog/StarterAside'
import { TagList } from '../../components/blog/TagList'
import { BlocksView } from '../common/BlocksView'
import { InternalLink, Rich } from '../common/Tx'
import { useStarterCopy } from '../../hooks/useStarterCopy'
import { ArticleShare } from './ArticleShare'
import type { BlogArticle } from '../../contracts/content/blog'

/**
 * An article of the blog: its masthead, the lead and the blocks (drawn by the same view as a docs page), the starter it ships
 * when it ships one, and the share bar. The words of the interface are in the `blog` catalog; the article's own are in its
 * blocks.
 */
export function ArticleView ({ article }: { article: BlogArticle }): JSX.Element {
  const t = useT('blog')
  const starterCopy = useStarterCopy()
  const { starter } = article
  const copy = starter !== undefined ? starterCopy(starter) : undefined

  return (
    <article className='wrap article'>
      <Masthead
        back={<InternalLink to='/blog' className='article-back'>{t('article.back')}</InternalLink>}
        title={article.title}
        date={{ iso: article.date, text: calendarDate(t, article.date, 'long') }}
        author={article.author}
        tags={<TagList tags={article.tags} className='article-tags' />}
      />

      <div className='article-body'>
        <Lead><Rich text={article.lead} /></Lead>
        <BlocksView blocks={article.blocks} snippets={article.snippets} />
      </div>

      {starter !== undefined && copy !== undefined && (
        <StarterAside
          eyebrow={t('article.starter.eyebrow')}
          title={copy.title}
          description={copy.description}
          command={<CommandLine command={starter.command} />}
          action={<InternalLink to='/starters' className='btn btn-ghost'>{t('article.starter.browse')}</InternalLink>}
        />
      )}

      <ArticleShare url={article.url} title={article.title} />
    </article>
  )
}
