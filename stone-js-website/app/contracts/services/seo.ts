import type { HeadContext } from '@stone-js/use-react'

/** What a page says about itself. Everything else about its head is the site's. */
export interface PageSeo {
  /** The page title, without the site name (the template adds it). */
  title: string
  description: string
  /** `website` by default; an article says so. */
  type?: 'website' | 'article'
  /** A social card path (from the site root), the brand card when omitted. */
  image?: string
  /** The page's own path. When given, the head carries its canonical URL. */
  path?: string
  /** Set for an article. */
  article?: { publishedAt: string, author: string }
  /** The path of the page's Markdown twin. When given, the head says it is there, for the readers that prefer Markdown (agents, tools). */
  twin?: string
  /** The home page is the brand: its title stands alone. */
  bare?: boolean
  /** Extra `<meta>` and `<link>` tags of the page itself (the home page's keywords, the blog's feed). */
  metas?: NonNullable<HeadContext['metas']>
  links?: NonNullable<HeadContext['links']>
}
