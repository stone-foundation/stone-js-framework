// What the build scripts need to know about the long-form content, read once and the same way by all of them:
// the site map, the blog list, a document with its listings, and the code a document refers to.
//
// The words of a page are data (`content/<kind>/<locale>/<id>.json`) and its code is in `content/<kind>/snippets/<id>.txt`
// (see app/lib/snippets.ts, which reads the same files in the app). Both the Markdown twins and the snippet check walk
// the blocks of a document, so the walk lives here.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const DEFAULT_LOCALE = 'en'

export const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), 'utf8'))

/** The canonical origin: the custom domain the site is served on (public/CNAME), the one place that says it. */
export const siteUrl = () => `https://${fs.readFileSync(path.join(ROOT, 'public/CNAME'), 'utf8').trim()}`

/** The routable pages of the docs, in sidebar order (a page marked `soon` has no article yet). */
export function docsPages () {
  const tree = readJson('app/data/docs.json')
  return tree.sections.flatMap((section) => section.items.filter((page) => page.soon !== true).map((page) => ({ ...page, section: section.id })))
}

/** The published articles of the blog, in the list's order (a draft is not pre-rendered). */
export const blogPosts = () => readJson('app/data/blog.json').posts.filter((post) => post.draft !== true)

/** The words of a catalog (`app/**\/i18n/<locale>/<namespace>.json`) found by its namespace. */
export function catalog (namespace, locale = DEFAULT_LOCALE, root = ROOT) {
  const found = []
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(file)
      else if (entry.name === `${namespace}.json` && path.basename(path.dirname(file)) === locale) found.push(file)
    }
  }
  walk(path.join(root, 'app'))
  if (found.length !== 1) throw new Error(`catalog ${namespace} (${locale}): expected one file, found ${found.length}`)
  return JSON.parse(fs.readFileSync(found[0], 'utf8'))
}

/**
 * Read a snippet file: the listings by name. A listing is opened by `=== <name> ===`, and the line may carry the mark of the
 * snippet check after the name: `=== <name> compile ===` (the listing is type-checked in CI) or `=== <name> skip: <reason> ===`
 * (it is shown as is, and the reason says why it cannot be checked).
 *
 * @returns A map from name to `{ code, verify }`, where `verify` is `{ mode: 'compile' }`, `{ mode: 'skip', reason }` or `undefined`.
 */
export function parseSnippets (source) {
  const listings = new Map()
  const parts = source.split(/^=== ([\w.-]+)(?: (compile|skip: [^\n]*?))? ===\n/m)
  // split with capture groups cycles [before, name, mark, body, name, mark, body, ...]
  for (let i = 1; i < parts.length; i += 3) {
    const mark = parts[i + 1]
    const verify = mark === undefined ? undefined : mark === 'compile' ? { mode: 'compile' } : { mode: 'skip', reason: mark.slice('skip: '.length) }
    listings.set(parts[i], { code: parts[i + 2].replace(/\n$/, ''), verify })
  }
  return listings
}

/**
 * The source of a snippet file with the listing `name` marked `compile`. The header line is found by comparing text, the way
 * `parseSnippets` reads it, and a listing the file does not hold leaves the source as it is.
 */
export function markCompile (source, name) {
  const lines = source.split('\n')
  const at = lines.indexOf(`=== ${name} ===`)
  if (at !== -1) lines[at] = `=== ${name} compile ===`
  return lines.join('\n')
}

/** One document of a collection with its listings, or `undefined` when it has none in this locale. */
export function loadDocument (kind, id, locale = DEFAULT_LOCALE) {
  const file = path.join(ROOT, 'content', kind, locale, `${id}.json`)
  if (!fs.existsSync(file)) return undefined
  const listings = path.join(ROOT, 'content', kind, 'snippets', `${id}.txt`)
  return {
    id,
    document: JSON.parse(fs.readFileSync(file, 'utf8')),
    snippets: fs.existsSync(listings) ? parseSnippets(fs.readFileSync(listings, 'utf8')) : new Map()
  }
}

/** The languages of a code block that are JavaScript or TypeScript: the ones the snippet check compiles. A block with no language is TypeScript. */
const SCRIPT = new Set(['ts', 'tsx', 'typescript', 'js', 'jsx', 'javascript', 'mjs', 'cjs'])
export const isScript = (lang) => SCRIPT.has(lang ?? 'ts')

/**
 * Every listing a list of blocks shows, in reading order: its name, its language and what role it plays (`code`, or one of the
 * two paradigms of a `codetabs` and a `codegroup` file). Blocks nested in a callout or a principle are walked too.
 */
export function codeReferences (blocks) {
  const refs = []
  const visit = (list) => {
    for (const block of list) {
      if (block.type === 'code') refs.push({ snippet: block.snippet, lang: block.lang, file: block.file, role: 'code' })
      if (block.type === 'codetabs') {
        refs.push({ snippet: block.decl, lang: block.lang, file: block.file, role: 'decl' })
        refs.push({ snippet: block.imp, lang: block.lang, file: block.file, role: 'imp' })
      }
      if (block.type === 'codegroup') {
        for (const file of block.files) {
          for (const role of ['code', 'decl', 'imp']) if (file[role] !== undefined) refs.push({ snippet: file[role], lang: file.lang, file: file.name, role })
        }
      }
      for (const key of ['body', 'principle', 'incarnation']) if (Array.isArray(block[key])) visit(block[key])
    }
  }
  visit(blocks)
  return refs
}
