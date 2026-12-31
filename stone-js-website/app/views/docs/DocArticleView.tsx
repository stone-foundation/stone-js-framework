import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import { twinOf } from '../../lib/twin'
import { ArticleTop } from '../../components/content/ArticleTop'
import { Lead } from '../../components/content/Lead'
import { Pager } from '../../components/content/Pager'
import { InternalLink, Rich } from '../common/Tx'
import { BlocksView } from '../common/BlocksView'
import type { DocsService } from '../../services/DocsService'
import type { DocArticle } from '../../contracts/services/docs'

type Sibling = ReturnType<DocsService['siblings']>

export interface DocArticleViewProps {
  article: DocArticle
  /** The pages around this one in reading order. */
  around: Sibling
}

/** A docs page: the title block (with the link to its Markdown twin), the lead, the blocks of the article, then the way to the previous and next pages. */
export function DocArticleView ({ article, around }: DocArticleViewProps): JSX.Element {
  const t = useT('docs')
  const nav = useT('docs-nav')
  const { document: doc, snippets } = article
  const target = (page?: { id: string, path: string }): { title: string, path: string } | undefined =>
    page !== undefined ? { title: nav(`pages.${page.id}`), path: page.path } : undefined

  return (
    <>
      <ArticleTop
        eyebrow={doc.eyebrow}
        title={doc.title}
        action={<a className='doc-twin' href={twinOf(article.path)} type='text/markdown' title={t('article.markdown.title')}>{t('article.markdown.label')}</a>}
      />
      <Lead><Rich text={doc.lead} /></Lead>
      <BlocksView blocks={doc.blocks} snippets={snippets} />
      <Pager
        label={t('article.pager.label')}
        previousLabel={t('article.pager.previous')}
        nextLabel={t('article.pager.next')}
        previous={target(around.previous)}
        next={target(around.next)}
        link={InternalLink}
      />
    </>
  )
}
