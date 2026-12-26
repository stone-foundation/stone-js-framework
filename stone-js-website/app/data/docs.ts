import tree from './docs.json'
import type { DocTree } from '../contracts/content/docs'

/**
 * The documentation's site map: sections, their groups and their pages, as ids and paths. The words (section titles,
 * page titles) are in the catalog `docs-nav`, under the same ids. The build reads the same file (`stone.config.mjs`) to know
 * which pages to pre-render, so a page exists in one place only.
 */
export const DOCS_TREE = tree as DocTree
