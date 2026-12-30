/** One article, as written in `blog.json`. */
export interface BlogPostFact {
  slug: string
  /** The publication day, `YYYY-MM-DD`. */
  date: string
  /** A key of `authors`. */
  author: string
  /** The id of the starter this article ships (see `starters.ts`), when it ships one. */
  starter?: string
  /** A draft is left out of the list, the feed and the pre-rendered pages. */
  draft?: boolean
}

/** A person who writes here. A name is a fact: it is not translated. */
export interface BlogAuthor {
  name: string
}

/**
 * A network an article can be shared to. `href` is a template: `{url}` and `{title}` are replaced by the encoded address and
 * title of the article. The names are brands, not words to translate.
 */
export interface ShareNetwork {
  id: string
  name: string
  href: string
}
