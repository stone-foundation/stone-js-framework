import { Service, IBlueprint } from '@stone-js/core'
import { HeadContext } from '@stone-js/use-react'
import type { II18n } from '@stone-js/i18n'
import type { SiteSettings } from '../contracts/config/site'
import type { PageSeo } from '../contracts/services/seo'

/**
 * The document head of a page: the brand-default social card (Open Graph and Twitter) under the page's own
 * words. Pages declare what is theirs; the rest is here, once, in the visitor's language.
 */
@Service({ alias: 'seo' })
export class SeoService {
  private readonly site: SiteSettings
  private readonly i18n: II18n

  constructor ({ blueprint, i18n }: { blueprint: IBlueprint, i18n: II18n }) {
    this.i18n = i18n
    this.site = blueprint.get('app.site') as SiteSettings
  }

  /**
   * Build the head of a page.
   *
   * @param page - What the page says about itself.
   * @returns The head context.
   */
  head (page: PageSeo): HeadContext {
    const t = this.i18n.forNamespace('seo')
    const { site } = this
    const image = `${site.url}${page.image ?? site.ogImage.path}`
    const type = page.type ?? 'website'
    const metas = [
      { property: 'og:type', content: type },
      { property: 'og:site_name', content: site.name },
      { property: 'og:title', content: page.title },
      { property: 'og:description', content: page.description },
      { property: 'og:image', content: image },
      { property: 'og:image:width', content: String(site.ogImage.width) },
      { property: 'og:image:height', content: String(site.ogImage.height) },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: page.title },
      { name: 'twitter:description', content: page.description },
      { name: 'twitter:image', content: image }
    ]
    metas.push(...((page.metas ?? []) as never[]))
    if (page.path !== undefined) metas.push({ property: 'og:url', content: `${site.url}${page.path}` } as never)
    if (page.article !== undefined) {
      metas.push({ property: 'article:published_time', content: page.article.publishedAt } as never, { name: 'author', content: page.article.author } as never)
    }

    const links = [
      ...(page.path !== undefined ? [{ rel: 'canonical', href: `${site.url}${page.path}` }] : []),
      ...(page.twin !== undefined ? [{ rel: 'alternate', type: 'text/markdown', href: `${site.url}${page.twin}` }] : []),
      ...(page.links ?? [])
    ]

    return {
      title: page.title,
      titleTemplate: page.bare === true ? undefined : t('titleTemplate', { name: site.name }),
      description: page.description,
      metas,
      links: links.length > 0 ? links : undefined,
      htmlAttributes: { lang: t.locale, dir: t.dir() }
    }
  }
}
