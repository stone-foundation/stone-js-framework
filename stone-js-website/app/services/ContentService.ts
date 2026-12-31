import { Service, IBlueprint } from '@stone-js/core'
import type { II18n } from '@stone-js/i18n'
import { parseSnippets } from '../lib/snippets'
import type { ContentBundle } from '../contracts/content/bundle'

/**
 * Every long-form content file, loaded only when a page asks for it: `content/<kind>/<locale>/<id>.json`.
 * The pattern is relative to this file: the build's root is not the project's, so an absolute `/content/...` finds nothing.
 */
const PREFIX = '../../content/'
const FILES = import.meta.glob<{ default: Record<string, unknown> }>('../../content/**/*.json')
/** The code listings of an entry: `content/<kind>/snippets/<id>.txt`, shared by every language. */
const LISTINGS = import.meta.glob<string>('../../content/**/*.txt', { query: '?raw', import: 'default' })

/**
 * Long-form content (the docs, the blog): authored per language under `content/`, loaded on demand, one entry at a time.
 *
 * Interface strings are in the catalogs next to the views and load with the locale. Long-form content does not:
 * a visitor reading one page must not download every page. A page loads its entry in `handle()`; the bundle is plain data
 * and travels in the page data, so the browser hydrates with the words already in hand.
 */
@Service({ alias: 'content' })
export class ContentService {
  private readonly fallback: string
  private readonly i18n: II18n

  constructor ({ blueprint, i18n }: { blueprint: IBlueprint, i18n: II18n }) {
    this.i18n = i18n
    this.fallback = blueprint.get<string>('stone.i18n.fallbackLocale', 'en')
  }

  /**
   * Load an entry in the visitor's language, or in the fallback language when it is not translated.
   *
   * @param kind - The collection (`docs`, `blog`).
   * @param id - The entry's id inside the collection, which is its path under the locale directory without extension.
   * @returns The bundle, or `undefined` when no such entry exists in any language.
   */
  async load (kind: string, id: string): Promise<ContentBundle | undefined> {
    const locale = this.i18n.locale
    for (const candidate of new Set([locale, this.fallback])) {
      const file = FILES[`${PREFIX}${kind}/${candidate}/${id}.json`]
      if (file !== undefined) {
        const listings = LISTINGS[`${PREFIX}${kind}/snippets/${id}.txt`]
        return {
          locale: candidate,
          resources: (await file()).default,
          snippets: listings !== undefined ? parseSnippets(await listings()) : {}
        }
      }
    }
    return undefined
  }
}
