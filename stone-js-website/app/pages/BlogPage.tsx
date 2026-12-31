import { JSX } from 'react'
import { SeoService } from '../services/SeoService'
import { BlogService } from '../services/BlogService'
import type { II18n } from '@stone-js/i18n'
import { FEED_PATH } from '../data/blog'
import { BlogIndexView } from '../views/blog/BlogIndexView'
import type { BlogPostSummary } from '../contracts/content/blog'
import { HeadContext, IPage, Page, PageRenderContext, ReactIncomingEvent } from '@stone-js/use-react'

/**
 * `/blog`: the articles. A page does three things and no more: it loads what its view needs, describes its head
 * (with the address of the RSS feed), and renders its view.
 */
@Page('/blog', { layout: 'site' })
export class BlogPage implements IPage<ReactIncomingEvent> {
  private readonly blog: BlogService
  private readonly seo: SeoService
  private readonly i18n: II18n

  constructor ({ blog, seo, i18n }: { blog: BlogService, seo: SeoService, i18n: II18n }) {
    this.i18n = i18n
    this.blog = blog
    this.seo = seo
  }

  handle (): BlogPostSummary[] {
    return this.blog.posts()
  }

  head (): HeadContext {
    const t = this.i18n.forNamespace('blog')
    return this.seo.head({
      title: t('meta.title'),
      description: t('meta.description'),
      path: '/blog',
      links: [{ rel: 'alternate', type: 'application/rss+xml', href: FEED_PATH, title: t('feed.title') }]
    })
  }

  render ({ data }: PageRenderContext<BlogPostSummary[]>): JSX.Element {
    return <BlogIndexView posts={data ?? []} />
  }
}
