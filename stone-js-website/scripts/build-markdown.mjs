// Writes what a machine reads, into `dist/`, after the SSG build:
//
//   dist/docs/<path>.md, dist/blog/<slug>.md   the Markdown twin of every docs page and blog article (a page's address + `.md`)
//   dist/llms.txt                              the map of the site, every page listed with its twin
//   dist/llms-full.txt                         the whole documentation in reading order, for one read
//
// Everything is generated from the content the pages are drawn from (`content/`, `app/data`, the catalogs), by the same walk over
// the same blocks, so a twin never says something its page does not. Nothing here is edited by hand, and `public/` holds no
// copy that could lag: `llms.txt` is the site map in another shape, not a second document to keep in step.
//
// Words of the generated files (the summary, the headings of `llms.txt`) are in `llms/<locale>.json`.
//
//   node scripts/build-markdown.mjs [--out <dir>]
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, DEFAULT_LOCALE, readJson, siteUrl, docsPages, blogPosts, catalog, loadDocument } from './lib/content.mjs'
import { renderDocument, format, internalUrl } from './lib/markdown.mjs'
import { loadPrompts } from './lib/prompt-twin.mjs'
import { importTs } from './lib/ts-module.mjs'

const outFlag = process.argv.indexOf('--out')
const OUT = outFlag === -1 ? path.join(ROOT, 'dist') : path.resolve(process.argv[outFlag + 1])
const SITE = siteUrl()
const NAME = 'Stone.js'
const VERSION = /APP_VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'app/version.ts'), 'utf8'))?.[1]
if (VERSION === undefined) throw new Error('build-markdown: cannot read app/version.ts')

const words = readJson(`llms/${DEFAULT_LOCALE}.json`)
const pages = docsPages()
const posts = blogPosts()
const nav = catalog('docs-nav')
const blogCatalog = catalog('blog')
const authors = readJson('app/data/blog.json').authors
const twinPaths = new Set([...pages.map((page) => page.path), ...posts.map((post) => `/blog/${post.slug}`)])

/** The site's catalogs the blocks read, and the twin's own words. */
const labels = { blocks: catalog('blocks'), docs: catalog('docs') }
const prompts = await loadPrompts({ root: ROOT, site: SITE, version: VERSION, pages })

/** The module catalogue of the ecosystem page, as the page draws it: a heading per tier, a line per module. */
async function moduleCatalog () {
  const { ECOSYSTEM } = await importTs(path.join(ROOT, 'app/data/ecosystem.ts'))
  const ecosystem = catalog('ecosystem')
  return (ctx) => ECOSYSTEM.map((tier) => {
    const lines = tier.modules.map((m) => {
      const name = `\`@stone-js/${m.id}\``
      return `- ${m.href !== undefined ? `[${name}](${internalUrl(m.href, ctx)})` : name}: ${ecosystem.modules[m.id]}`
    })
    return [`${'#'.repeat(ctx.level + 1)} ${ecosystem.tiers[tier.id].title}`, ecosystem.tiers[tier.id].blurb, lines.join('\n')].join('\n\n')
  }).join('\n\n')
}

const catalogRenderer = await moduleCatalog()

const context = (snippets, level, extra = {}) => ({
  site: SITE,
  twinned: (route) => twinPaths.has(route),
  snippets,
  labels,
  words: words.words,
  level,
  prompt: prompts?.resolve,
  catalog: catalogRenderer,
  ...extra
})

/** One docs page, ready to render: its document with the module prompt placed in it when the page has one. */
function docsEntry (page) {
  const loaded = loadDocument('docs', page.id)
  if (loaded === undefined) throw new Error(`build-markdown: no article for ${page.path}`)
  const { document } = loaded
  const blocks = prompts === undefined ? document.blocks : prompts.place(page.path, document.blocks)
  return { page, document, blocks, snippets: loaded.snippets }
}

/** One article of the blog, ready to render. */
function blogEntry (post) {
  const loaded = loadDocument('blog', post.slug)
  if (loaded === undefined) throw new Error(`build-markdown: no article for /blog/${post.slug}`)
  return { post, document: loaded.document, snippets: loaded.snippets, card: blogCatalog.posts[post.slug] }
}

const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text, 'utf8')
}
const target = (route) => path.join(OUT, `${route}.md`)

// ---- the twins

const docs = pages.map(docsEntry)
const articles = posts.map(blogEntry)
let twins = 0

for (const { page, document, blocks, snippets } of docs) {
  const url = `${SITE}${page.path}`
  write(target(page.path), renderDocument({
    title: document.title,
    lines: [format(words.twin.canonical, { url }), format(words.twin.docs, { name: NAME, version: VERSION })],
    lead: document.lead,
    blocks
  }, context(snippets, 1)))
  twins++
}

for (const { post, document, snippets, card } of articles) {
  const url = `${SITE}/blog/${post.slug}`
  write(target(`/blog/${post.slug}`), renderDocument({
    title: card.title,
    lines: [
      format(words.twin.canonical, { url }),
      format(words.twin.blog, { name: NAME, date: post.date, author: authors[post.author].name }),
      format(words.twin.tags, { tags: card.tags.join(', ') })
    ],
    lead: document.lead,
    blocks: document.blocks
  }, context(snippets, 1)))
  twins++
}

// ---- llms-full.txt: every docs page in sidebar order, each introduced by its title and address

const full = [
  `# ${format(words.full.title, { name: NAME })}`,
  `> ${words.site.summary}`,
  format(words.full.version, { version: VERSION }),
  format(words.full.generated, { url: `${SITE}/docs` })
]
for (const { page, document, blocks, snippets } of docs) {
  full.push('---')
  full.push(renderDocument({
    title: document.title,
    lines: [format(words.full.url, { url: `${SITE}${page.path}` }), format(words.full.section, { section: document.eyebrow })],
    lead: document.lead,
    blocks
  }, context(snippets, 2)).trimEnd())
}
write(path.join(OUT, 'llms-full.txt'), `${full.join('\n\n')}\n`)

// ---- llms.txt: the same pages, as a map

const sectionOf = new Map()
for (const page of pages) sectionOf.set(page.section, [...(sectionOf.get(page.section) ?? []), page])
const link = (title, url, note) => `- [${title}](${url})${note === undefined || note === '' ? '' : `: ${note}`}`
const absolute = (item) => item.url ?? `${SITE}${item.path}`
const descriptionOf = new Map(docs.map(({ page, document }) => [page.id, document.head.description]))

const map = [
  `# ${NAME}`,
  `> ${words.site.summary}`,
  ...words.site.details,
  `## ${words.sections.title}\n${words.sections.items.map((item) => link(item.title, absolute(item), item.note)).join('\n')}`,
  ...[...sectionOf].map(([id, items]) => [
    `## ${nav.sections[id].title}`,
    nav.sections[id].blurb,
    items.map((page) => link(nav.pages[page.id], `${SITE}${page.path}.md`, descriptionOf.get(page.id))).join('\n')
  ].join('\n\n')),
  `## ${words.blog.title}\n${articles.map(({ post, card }) => link(card.title, `${SITE}/blog/${post.slug}.md`, card.excerpt)).join('\n')}`,
  `## ${words.optional.title}\n${words.optional.items.map((item) => link(item.title, absolute(item), item.note)).join('\n')}`
]
write(path.join(OUT, 'llms.txt'), `${map.join('\n\n')}\n`)

// ---- what was written is what the site has

const missing = [...twinPaths].filter((route) => !fs.existsSync(target(route)))
if (missing.length > 0) {
  console.error(`build-markdown: no twin was written for ${missing.join(', ')}`)
  process.exit(1)
}
console.log(`build-markdown: ${twins} Markdown twin(s) (${docs.length} docs page(s), ${articles.length} article(s)), llms.txt and llms-full.txt (version ${VERSION}${prompts === undefined ? '' : ', with prompts'}) in ${path.relative(process.cwd(), OUT) || '.'}`)
