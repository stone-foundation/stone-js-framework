// Checks the long-form content (`content/docs`, `content/blog`): every document is well formed, every listing it names
// exists, every internal link lands on a page of the site, every entry of the docs' site map and of the blog's list has its
// article, and a translation keeps the structure of the reference language.
// It also checks the words of the machine-readable files (`llms/<locale>.json`) and that every page can be described in `llms.txt`.
//   node scripts/check-content.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_LOCALE = 'en'
const KINDS = new Set(['h2', 'h3', 'p', 'list', 'code', 'codetabs', 'codegroup', 'callout', 'principle', 'define', 'aphorism', 'props', 'table', 'seealso', 'glossary', 'button', 'lifecycle', 'diagram', 'catalog', 'prompt'])
const CALLOUTS = new Set(['note', 'important', 'future'])
const DIAGRAM_KINDS = new Set(['core', 'context', 'client', 'domain', 'store', 'ghost'])
const problems = []
const fail = (where, message) => problems.push(`${where}: ${message}`)

const tree = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/data/docs.json'), 'utf8'))
const pages = tree.sections.flatMap((s) => s.items)
const paths = new Set(pages.map((p) => p.path))
const ids = new Set(pages.map((p) => p.id))

const blogData = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/data/blog.json'), 'utf8'))
const slugs = new Set(blogData.posts.map((p) => p.slug))
const authors = new Set(Object.keys(blogData.authors))
const starterIds = new Set([...fs.readFileSync(path.join(ROOT, 'app/data/starters.ts'), 'utf8').matchAll(/(?:id: |blogStarter\()'([\w-]+)'/g)].map((m) => m[1]))

const walk = (dir, out = []) => {
  if (!fs.existsSync(dir)) return out
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out); else out.push(p)
  }
  return out
}

/** The inline markup of a catalog string must balance and stay inside the closed set. */
function checkRich (where, text) {
  if (typeof text !== 'string') return fail(where, 'expected a string')
  if (/[\u2013\u2014]/.test(text)) fail(where, 'em-dash or en-dash in content')
  const stack = []
  for (const m of text.matchAll(/<(\/?)(code|strong|em|kbd|a|link|br)((?:\s+[a-z-]+="[^"]*")*)\s*(\/?)>/g)) {
    const [, closing, tag, attrs, self] = m
    if (tag === 'br' || self === '/') continue
    if (closing === '/') { if (stack.pop() !== tag) fail(where, `closing </${tag}> does not match`) } else {
      stack.push(tag)
      if (tag === 'link') {
        const to = /to="([^"]*)"/.exec(attrs)?.[1]
        if (to === undefined) fail(where, '<link> without to')
        else if (to.startsWith('/docs')) {
          const target = to.split('#')[0]
          if (!paths.has(target)) fail(where, `link to ${to}: no such docs page`)
        } else if (to.startsWith('/blog/')) {
          if (!slugs.has(to.slice('/blog/'.length).split('#')[0])) fail(where, `link to ${to}: no such article`)
        }
      }
    }
  }
  if (stack.length > 0) fail(where, `unclosed <${stack.join('>, <')}>`)
  if (/<(?!\/?(code|strong|em|kbd|a|link|br)\b)[a-zA-Z]/.test(text.replace(/&lt;|&gt;/g, ''))) fail(where, 'markup outside the closed set (write a literal < as &lt;)')
}

function checkBody (where, body, ctx) {
  if (typeof body === 'string') return checkRich(where, body)
  if (!Array.isArray(body)) return fail(where, 'body is neither text nor blocks')
  body.forEach((b, i) => checkBlock(`${where}[${i}]`, b, ctx))
}

function checkBlock (where, b, ctx) {
  if (!KINDS.has(b.type)) return fail(where, `unknown block type ${b.type}`)
  const need = (...keys) => keys.forEach((k) => { if (b[k] === undefined) fail(where, `${b.type} needs ${k}`) })
  const snippet = (name) => { ctx.used.add(name); if (!ctx.snippets.has(name)) fail(where, `snippet ${name} not found`) }
  switch (b.type) {
    case 'h2': case 'h3':
      need('text'); checkRich(where, b.text)
      if (ctx.kind === 'docs') need('id')
      if (b.id !== undefined) {
        if (ctx.ids.has(b.id)) fail(where, `duplicate anchor #${b.id}`)
        ctx.ids.add(b.id)
      }
      break
    case 'p': need('text'); checkRich(where, b.text); break
    case 'list': need('items'); b.items?.forEach((x, i) => checkRich(`${where}.items[${i}]`, x)); break
    case 'code': need('snippet'); snippet(b.snippet); break
    case 'codetabs': need('decl', 'imp'); snippet(b.decl); snippet(b.imp); break
    case 'codegroup': need('files'); b.files?.forEach((f) => { for (const k of ['code', 'decl', 'imp']) if (f[k] !== undefined) snippet(f[k]) }); break
    case 'callout':
      need('body'); checkBody(`${where}.body`, b.body, ctx)
      if (b.kind !== undefined && !CALLOUTS.has(b.kind)) fail(where, `unknown callout kind ${b.kind}`)
      break
    case 'principle': need('principle', 'incarnation'); checkBody(`${where}.principle`, b.principle, ctx); checkBody(`${where}.incarnation`, b.incarnation, ctx); break
    case 'define': need('term', 'body'); checkBody(`${where}.body`, b.body, ctx); break
    case 'aphorism': need('text'); checkRich(where, b.text); break
    case 'props': need('rows'); b.rows?.forEach((r, i) => { for (const k of ['name', 'type', 'desc']) if (r[k] === undefined) fail(`${where}.rows[${i}]`, `missing ${k}`); checkRich(`${where}.rows[${i}].desc`, r.desc) }); break
    case 'table': need('head', 'rows'); b.head?.forEach((h, i) => checkRich(`${where}.head[${i}]`, h)); b.rows?.forEach((row, i) => { if (row.length !== b.head.length) fail(`${where}.rows[${i}]`, 'cells do not match the header'); row.forEach((c, j) => checkRich(`${where}.rows[${i}][${j}]`, c)) }); break
    case 'seealso': need('links'); b.links?.forEach((l, i) => { if (!paths.has(l.path)) fail(`${where}.links[${i}]`, `${l.path} is not a docs page`) }); break
    case 'glossary': need('terms'); b.terms?.forEach((t, i) => checkRich(`${where}.terms[${i}].def`, t.def)); break
    case 'button': need('href', 'text'); checkRich(where, b.text); break
    case 'lifecycle': need('stages'); break
    case 'prompt': need('slot'); break // the slot and the module are proven against the prompts' data by check-prompts
    case 'diagram': {
      need('caption', 'nodes')
      if (typeof b.caption === 'string' && /[\u2013\u2014]/.test(b.caption)) fail(where, 'em-dash or en-dash in content')
      if (b.layout !== undefined && !['flow', 'hub'].includes(b.layout)) fail(where, `unknown diagram layout ${b.layout}`)
      const count = Array.isArray(b.nodes) ? b.nodes.length : 0
      b.nodes?.forEach((n, i) => {
        if (typeof n.label !== 'string') fail(`${where}.nodes[${i}]`, 'missing label')
        if (n.kind !== undefined && !DIAGRAM_KINDS.has(n.kind)) fail(`${where}.nodes[${i}]`, `unknown node kind ${n.kind}`)
        for (const k of ['label', 'sub']) if (/[\u2013\u2014]/.test(n[k] ?? '')) fail(`${where}.nodes[${i}]`, `em-dash or en-dash in ${k}`)
      })
      b.edges?.forEach((e, i) => {
        for (const k of ['from', 'to']) if (!Number.isInteger(e[k]) || e[k] < 0 || e[k] >= count) fail(`${where}.edges[${i}]`, `${k} is not a node of the diagram`)
        if (/[\u2013\u2014]/.test(e.label ?? '')) fail(`${where}.edges[${i}]`, 'em-dash or en-dash in label')
      })
      break
    }
    default: break
  }
}

/**
 * One collection of long-form content. `listed` is the set of ids the app knows (the docs' site map, the blog's list): a file
 * outside it is an orphan, an id without a file is a missing article in the reference language.
 */
const COLLECTIONS = [
  { kind: 'docs', listed: ids, required: ['head', 'eyebrow', 'title', 'lead', 'blocks'], where: 'the site map (app/data/docs.json)' },
  { kind: 'blog', listed: slugs, required: ['lead', 'blocks'], where: 'the blog list (app/data/blog.json)' }
]
const structure = {}
const localesOf = {}

for (const { kind, listed, required, where: listedIn } of COLLECTIONS) {
  const base = path.join(ROOT, 'content', kind)
  const locales = fs.existsSync(base) ? fs.readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name !== 'snippets').map((e) => e.name) : []
  localesOf[kind] = locales
  for (const locale of locales) {
    const dir = path.join(base, locale)
    const seen = new Set()
    for (const file of walk(dir).filter((f) => f.endsWith('.json'))) {
      const id = path.relative(dir, file).replace(/\.json$/, '')
      const where = `content/${kind}/${locale}/${id}`
      seen.add(id)
      if (!listed.has(id)) fail(where, `not in ${listedIn}`)
      let doc
      try { doc = JSON.parse(fs.readFileSync(file, 'utf8')) } catch (e) { fail(where, `invalid JSON: ${e.message}`); continue }
      for (const k of required) if (doc[k] === undefined) fail(where, `missing ${k}`)
      if (kind === 'docs' && doc.head !== undefined) for (const k of ['title', 'description']) if (typeof doc.head[k] !== 'string') fail(where, `head.${k} missing`)
      checkRich(`${where}.lead`, doc.lead)
      const snippetFile = path.join(base, 'snippets', `${id}.txt`)
      const snippets = new Set(fs.existsSync(snippetFile) ? [...fs.readFileSync(snippetFile, 'utf8').matchAll(/^=== ([\w.-]+)(?: (?:compile|skip: .*?))? ===$/gm)].map((m) => m[1]) : [])
      const ctx = { kind, snippets, used: new Set(), ids: new Set() }
      ;(doc.blocks ?? []).forEach((b, i) => checkBlock(`${where}.blocks[${i}]`, b, ctx))
      for (const s of snippets) if (!ctx.used.has(s)) fail(where, `snippet ${s} is never used`)
      structure[`${kind}/${locale}/${id}`] = (doc.blocks ?? []).map((b) => b.type).join(',')
    }
    if (locale === DEFAULT_LOCALE) for (const id of listed) if (!seen.has(id)) fail(`content/${kind}/${locale}/${id}`, `listed in ${listedIn} but has no article`)
  }
  for (const locale of locales.filter((l) => l !== DEFAULT_LOCALE)) {
    for (const key of Object.keys(structure).filter((k) => k.startsWith(`${kind}/${locale}/`))) {
      const reference = structure[`${kind}/${DEFAULT_LOCALE}/${key.slice(`${kind}/${locale}/`.length)}`]
      if (reference !== undefined && reference !== structure[key]) fail(`content/${key}`, `blocks differ from the ${DEFAULT_LOCALE} article (translations keep the structure)`)
    }
  }
}

// The blog's facts: a known author, a starter that exists, one entry per slug, and a card (title, excerpt, tags) in every catalog.
const seenSlugs = new Set()
for (const post of blogData.posts) {
  const where = `app/data/blog.json ${post.slug}`
  if (seenSlugs.has(post.slug)) fail(where, 'duplicate slug')
  seenSlugs.add(post.slug)
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(post.slug)) fail(where, 'a slug is lower-case words joined by dashes (it is a catalog key and an address)')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(post.date)) fail(where, `date ${post.date} is not YYYY-MM-DD`)
  if (!authors.has(post.author)) fail(where, `unknown author ${post.author}`)
  if (post.starter !== undefined && !starterIds.has(post.starter)) fail(where, `unknown starter ${post.starter}`)
  if (!fs.existsSync(path.join(ROOT, 'public/og', `${post.slug}.jpg`))) fail(where, `no social card public/og/${post.slug}.jpg`)
}
for (const file of walk(path.join(ROOT, 'app')).filter((f) => /[\\/]i18n[\\/][^\\/]+[\\/]blog\.json$/.test(f))) {
  const cards = JSON.parse(fs.readFileSync(file, 'utf8')).posts ?? {}
  const where = path.relative(ROOT, file)
  for (const slug of slugs) {
    const card = cards[slug]
    if (card === undefined) { fail(where, `no card for ${slug} (posts.${slug})`); continue }
    for (const k of ['title', 'excerpt']) if (typeof card[k] !== 'string' || card[k] === '') fail(where, `posts.${slug}.${k} missing`)
    if (!Array.isArray(card.tags) || card.tags.length === 0) fail(where, `posts.${slug}.tags missing`)
    for (const text of [card.title, card.excerpt, ...(card.tags ?? [])]) if (/[\u2013\u2014]/.test(text ?? '')) fail(where, `posts.${slug}: em-dash or en-dash in content`)
  }
  for (const slug of Object.keys(cards)) if (!slugs.has(slug)) fail(where, `posts.${slug} is not in the blog list`)
}

// The machine-readable surfaces (`scripts/build-markdown.mjs`): the words of `llms.txt` and of the Markdown twins live in
// `llms/<locale>.json`, and every page that has a twin needs what the generated files say about it (a description for `llms.txt`).
const llmsFile = path.join(ROOT, 'llms', `${DEFAULT_LOCALE}.json`)
if (!fs.existsSync(llmsFile)) fail('llms/en.json', 'missing: it holds the words of llms.txt, llms-full.txt and the Markdown twins')
else {
  const llms = JSON.parse(fs.readFileSync(llmsFile, 'utf8'))
  const text = (where, value) => { if (typeof value !== 'string' || value === '') fail(`llms/en.json ${where}`, 'expected a text'); else if (/[\u2013\u2014]/.test(value)) fail(`llms/en.json ${where}`, 'em-dash or en-dash in content') }
  for (const [where, value] of [['site.summary', llms.site?.summary], ['sections.title', llms.sections?.title], ['blog.title', llms.blog?.title], ['optional.title', llms.optional?.title], ...['title', 'version', 'generated', 'url', 'section'].map((k) => [`full.${k}`, llms.full?.[k]]), ...['canonical', 'docs', 'blog', 'tags'].map((k) => [`twin.${k}`, llms.twin?.[k]]), ...['hooks', 'diagram'].map((k) => [`words.${k}`, llms.words?.[k]])]) text(where, value)
  ;(llms.site?.details ?? []).forEach((d, i) => text(`site.details[${i}]`, d))
  for (const group of ['sections', 'optional']) {
    ;(llms[group]?.items ?? []).forEach((item, i) => {
      text(`${group}.items[${i}].title`, item.title); text(`${group}.items[${i}].note`, item.note)
      if (item.path === undefined && item.url === undefined) fail(`llms/en.json ${group}.items[${i}]`, 'needs a path (an address of the site) or a url')
    })
  }
}
for (const page of pages.filter((p) => p.soon !== true)) {
  if (page.path.endsWith('.md')) fail(`app/data/docs.json ${page.id}`, 'a page address cannot end in .md: that is where its Markdown twin lives')
  const description = structure[`docs/${DEFAULT_LOCALE}/${page.id}`] === undefined ? undefined : JSON.parse(fs.readFileSync(path.join(ROOT, 'content/docs', DEFAULT_LOCALE, `${page.id}.json`), 'utf8')).head?.description
  if (typeof description === 'string' && description.trim() === '') fail(`content/docs/${DEFAULT_LOCALE}/${page.id}`, 'head.description is empty: llms.txt describes each page with it')
}

if (problems.length > 0) {
  console.error(`check-content: ${problems.length} problem(s)\n` + problems.slice(0, 60).map((p) => `  ${p}`).join('\n') + (problems.length > 60 ? `\n  ... ${problems.length - 60} more` : ''))
  process.exit(1)
}
console.log(`check-content: ${Object.keys(structure).length} document(s) (${COLLECTIONS.map(({ kind }) => `${kind}: ${localesOf[kind].join(', ')}`).join('; ')}), every link, listing and anchor resolves`)
