import { Service, IBlueprint } from '@stone-js/core'
import type { II18n } from '@stone-js/i18n'
import { BLOG } from '../data/blog'
import type { BlogPostFact } from '../contracts/data/blog'
import { ContentService } from './ContentService'
import { StartersService } from './StartersService'
import type { SiteSettings } from '../contracts/config/site'
import type { BlogArticle, BlogDocument, BlogPostSummary } from '../contracts/content/blog'

/**
 * The blog: which articles exist, what a card says about each, and the article itself.
 *
 * The facts (day, author, the starter an article ships) are in `app/data/blog.json`. A card's words (title, excerpt, tags)
 * are in the `blog` catalog under `posts.<slug>`: they are small, they load with the rest of the interface, and so the index
 * and the landing page can show every card without downloading an article. The body of an article is
 * `content/blog/<locale>/<slug>.json`, loaded on demand through `ContentService`, one at a time.
 */
@Service({ alias: 'blog' })
export class BlogService {
  private readonly content: ContentService
  private readonly starters: StartersService
  private readonly origin: string
  private readonly i18n: II18n

  constructor ({ content, starters, blueprint, i18n }: { content: ContentService, starters: StartersService, blueprint: IBlueprint, i18n: II18n }) {
    this.i18n = i18n
    this.content = content
    this.starters = starters
    this.origin = (blueprint.get('app.site') as SiteSettings).url
  }

  /**
   * The published articles, newest first. Articles of the same day are ordered by slug, so the order never varies.
   *
   * @returns One summary per article, in the visitor's language.
   */
  posts (): BlogPostSummary[] {
    return BLOG.posts
      .filter((fact) => fact.draft !== true)
      .sort((a, b) => (a.date === b.date ? a.slug.localeCompare(b.slug) : a.date < b.date ? 1 : -1))
      .map((fact) => this.summary(fact))
  }

  /** The facts about an article, `undefined` when there is no such article. */
  find (slug: string): BlogPostFact | undefined {
    return BLOG.posts.find((fact) => fact.slug === slug)
  }

  /**
   * Load an article. A draft is not listed anywhere, but it can still be reached by its address.
   *
   * @param slug - The article's slug.
   * @returns The article, or `undefined` when there is no such article or it has no content.
   */
  async article (slug: string): Promise<BlogArticle | undefined> {
    const fact = this.find(slug)
    if (fact === undefined) return undefined
    const bundle = await this.content.load('blog', slug)
    if (bundle === undefined) return undefined
    const { lead, blocks } = bundle.resources as unknown as BlogDocument
    return {
      ...this.summary(fact),
      url: `${this.origin}/blog/${slug}`,
      locale: bundle.locale,
      lead,
      blocks,
      snippets: bundle.snippets,
      starter: fact.starter !== undefined ? this.starters.find(fact.starter) : undefined
    }
  }

  private summary ({ slug, date, author }: BlogPostFact): BlogPostSummary {
    const t = this.i18n.forNamespace('blog')
    return {
      slug,
      title: t(`posts.${slug}.title`),
      excerpt: t(`posts.${slug}.excerpt`),
      date,
      author: BLOG.authors[author]?.name ?? author,
      tags: t.items<string>(`posts.${slug}.tags`)
    }
  }
}
