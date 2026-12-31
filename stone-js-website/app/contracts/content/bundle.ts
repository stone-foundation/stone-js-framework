/** A content entry, ready to travel with a page: serialisable, so it crosses from server to browser in the page data. */
export interface ContentBundle {
  /** The locale the words are in (the visitor's, or the fallback when the entry is not translated yet). */
  locale: string
  resources: Record<string, unknown>
  /** The entry's code listings by name, when it has any. They are code, so they do not depend on the locale. */
  snippets: Record<string, string>
}
