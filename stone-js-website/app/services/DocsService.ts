import { Service } from '@stone-js/core'
import { ContentService } from './ContentService'
import { DOCS_TREE } from '../data/docs'
import type { DocDocument, DocPageEntry, DocTree } from '../contracts/content/docs'
import type { DocArticle, DocLocation } from '../contracts/services/docs'

/**
 * The documentation: its site map and its articles. The map answers "where is this page" (breadcrumbs, sidebar,
 * previous and next), the articles come from `content/docs` through `ContentService`, one page at a time.
 */
@Service({ alias: 'docs' })
export class DocsService {
  private readonly content: ContentService
  private readonly spine: DocPageEntry[]

  constructor ({ content }: { content: ContentService }) {
    this.content = content
    this.spine = DOCS_TREE.sections.flatMap((section) => section.items).filter((page) => page.soon !== true)
  }

  /** The whole site map. */
  tree (): DocTree {
    return DOCS_TREE
  }

  /** The routable pages, in reading order. */
  pages (): DocPageEntry[] {
    return this.spine
  }

  /**
   * Where a path sits in the tree.
   *
   * @param path - A docs path (`/docs/start/install`).
   * @returns Its section and the page, or `undefined` when it is not in the tree.
   */
  locate (path: string): DocLocation | undefined {
    for (const section of DOCS_TREE.sections) {
      const page = section.items.find((p) => p.path === path)
      if (page !== undefined) return { section, page }
    }
    return undefined
  }

  /** The pages before and after a path in reading order. */
  siblings (path: string): { previous?: DocPageEntry, next?: DocPageEntry } {
    const index = this.spine.findIndex((p) => p.path === path)
    return index === -1 ? {} : { previous: this.spine[index - 1], next: this.spine[index + 1] }
  }

  /**
   * Load the article at a path.
   *
   * @param path - A docs path.
   * @returns The article, or `undefined` when the path is not a page of the docs or has no content.
   */
  async article (path: string): Promise<DocArticle | undefined> {
    const location = this.locate(path)
    if (location === undefined || location.page.soon === true) return undefined
    const bundle = await this.content.load('docs', location.page.id)
    if (bundle === undefined) return undefined
    return { id: location.page.id, path, locale: bundle.locale, document: bundle.resources as unknown as DocDocument, snippets: bundle.snippets }
  }
}
