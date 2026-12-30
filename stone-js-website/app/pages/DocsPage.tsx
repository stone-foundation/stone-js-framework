import { JSX } from 'react'
import { RouteNotFoundError } from '@stone-js/router'
import { twinOf } from '../lib/twin'
import { SeoService } from '../services/SeoService'
import { DocsService } from '../services/DocsService'
import type { DocArticle } from '../contracts/services/docs'
import { DocArticleView } from '../views/docs/DocArticleView'
import { HeadContext, IPage, Page, PageHeadContext, PageRenderContext, ReactIncomingEvent } from '@stone-js/use-react'

/** What the page loads: the article and the pages around it. */
interface DocsPageData {
  article: DocArticle
  around: ReturnType<DocsService['siblings']>
}

/**
 * Every page of the documentation: `/docs`, `/docs/<section>` and `/docs/<section>/<page>`. One class serves them all,
 * because a docs page is content, not code: the site map in `app/data/docs.json` says which paths exist, `DocsService`
 * loads the article for the path, and the view draws it. Adding a page is adding a content file and a line in the map.
 */
@Page(['/docs', '/docs/:section', '/docs/:section/:slug'], { layout: 'docs' })
export class DocsPage implements IPage<ReactIncomingEvent> {
  private readonly docs: DocsService
  private readonly seo: SeoService

  constructor ({ docs, seo }: { docs: DocsService, seo: SeoService }) {
    this.docs = docs
    this.seo = seo
  }

  async handle (event: ReactIncomingEvent): Promise<DocsPageData> {
    const path = event.pathname.replace(/\/+$/, '') || '/'
    const article = await this.docs.article(path)
    if (article === undefined) throw new RouteNotFoundError(`No documentation page at ${path}`)
    return { article, around: this.docs.siblings(path) }
  }

  head ({ data }: PageHeadContext<DocsPageData>): HeadContext {
    const { document, path } = (data as DocsPageData).article
    return this.seo.head({ title: document.head.title, description: document.head.description, path, twin: twinOf(path) })
  }

  render ({ data }: PageRenderContext<DocsPageData>): JSX.Element {
    const { article, around } = data as DocsPageData
    return <DocArticleView article={article} around={around} />
  }
}
