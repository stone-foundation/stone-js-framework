import type { DocDocument, DocPageEntry, DocSectionEntry } from '../content/docs'

/** Where a page sits in the tree. */
export interface DocLocation {
  section: DocSectionEntry
  page: DocPageEntry
}

/** A docs article, ready to travel with its page: serialisable, so the browser hydrates with the words in hand. */
export interface DocArticle {
  id: string
  path: string
  /** The language the words are in (the fallback when the page is not translated yet). */
  locale: string
  document: DocDocument
  /** The code listings the document refers to, by name. */
  snippets: Record<string, string>
}
