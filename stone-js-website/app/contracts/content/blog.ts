import type { Starter } from '../data/starters'
import type { DocBlock } from './docs'

/**
 * What a card of the blog shows, in the visitor's language. The index of the blog and the landing page both read this,
 * so a title is written once and an article and its card never disagree.
 */
export interface BlogPostSummary {
  slug: string
  title: string
  excerpt: string
  /** The publication day, `YYYY-MM-DD`: a view formats it for the language. */
  date: string
  /** The author's name. */
  author: string
  tags: string[]
}

/**
 * The shape of an article as it is authored: `content/blog/<locale>/<slug>.json`. Its title, excerpt and tags are the card's
 * words (`blog` catalog, `posts.<slug>`); the document holds what only the article needs. Blocks are the docs' blocks
 * (see `types/docs.ts`), headings without an anchor, and the diagram.
 */
export interface BlogDocument {
  /** Inline content (the inline markup of `RichText`): the opening paragraph. */
  lead: string
  blocks: DocBlock[]
}

/** An article, ready to travel with its page: serialisable, so the browser hydrates with the words in hand. */
export interface BlogArticle extends BlogPostSummary {
  /** The article's address, absolute (what a share button sends). */
  url: string
  /** The language the body is in (the fallback when the article is not translated yet). */
  locale: string
  lead: string
  blocks: DocBlock[]
  /** The code listings the blocks refer to, by name. */
  snippets: Record<string, string>
  /** The starter the article ships, when it ships one. */
  starter?: Starter
}
