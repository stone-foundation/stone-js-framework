import { JSX } from 'react'
import { RouteNotFoundError } from '@stone-js/router'
import { SeoService } from '../services/SeoService'
import { BlogService } from '../services/BlogService'
import { cardOf } from '../data/blog'
import { twinOf } from '../lib/twin'
import { ArticleView } from '../views/blog/ArticleView'
import type { BlogArticle } from '../contracts/content/blog'
import { HeadContext, IPage, Page, PageHeadContext, PageRenderContext, ReactIncomingEvent } from '@stone-js/use-react'

/**
 * `/blog/:slug`: one article. Every article is content, not code: `app/data/blog.json` says which exist, `BlogService`
 * loads the one asked for, and the view draws it. Adding an article is adding a content file and a line in that list.
 */
@Page('/blog/:slug', { layout: 'site' })
export class BlogArticlePage implements IPage<ReactIncomingEvent> {
  private readonly blog: BlogService
  private readonly seo: SeoService

  constructor ({ blog, seo }: { blog: BlogService, seo: SeoService }) {
    this.blog = blog
    this.seo = seo
  }

  async handle (event: ReactIncomingEvent): Promise<BlogArticle> {
    const slug = event.getParam<string>('slug') ?? ''
    const article = await this.blog.article(slug)
    if (article === undefined) throw new RouteNotFoundError(`No article at /blog/${slug}`)
    return article
  }

  head ({ data }: PageHeadContext<BlogArticle>): HeadContext {
    const { slug, title, excerpt, date, author } = data as BlogArticle
    return this.seo.head({
      title,
      description: excerpt,
      type: 'article',
      image: cardOf(slug),
      path: `/blog/${slug}`,
      twin: twinOf(`/blog/${slug}`),
      article: { publishedAt: date, author }
    })
  }

  render ({ data }: PageRenderContext<BlogArticle>): JSX.Element {
    return <ArticleView article={data as BlogArticle} />
  }
}
