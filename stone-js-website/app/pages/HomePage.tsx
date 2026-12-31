import { JSX } from 'react'
import { SeoService } from '../services/SeoService'
import type { II18n } from '@stone-js/i18n'
import { BlogService } from '../services/BlogService'
import { LandingView } from '../views/landing/LandingView'
import type { BlogPostSummary } from '../contracts/content/blog'
import { HeadContext, IPage, Page, PageRenderContext, ReactIncomingEvent } from '@stone-js/use-react'

/**
 * The landing page: Le Continuum. The hero is the thesis; every section below it is a proof. It brings its own header and
 * footer, and its sections own their theme (obsidian and paper alternate).
 */
@Page('/')
export class HomePage implements IPage<ReactIncomingEvent> {
  private readonly seo: SeoService
  private readonly blog: BlogService
  private readonly i18n: II18n

  constructor ({ seo, blog, i18n }: { seo: SeoService, blog: BlogService, i18n: II18n }) {
    this.i18n = i18n
    this.seo = seo
    this.blog = blog
  }

  /** The latest articles, for the Blog section. */
  handle (): BlogPostSummary[] {
    return this.blog.posts().slice(0, 4)
  }

  head (): HeadContext {
    const t = this.i18n.forNamespace('landing-page')
    return this.seo.head({
      title: t('meta.title'),
      description: t('meta.description'),
      path: '/',
      bare: true,
      metas: [
        { name: 'author', content: t('meta.author') },
        { name: 'keywords', content: t('meta.keywords') }
      ]
    })
  }

  render ({ data }: PageRenderContext<BlogPostSummary[]>): JSX.Element {
    return <LandingView posts={data ?? []} />
  }
}
