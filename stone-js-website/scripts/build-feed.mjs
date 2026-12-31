import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Generates dist/blog/feed.xml from the blog's own sources, after the SSG build: the facts in `app/data/blog.json`, the cards'
 * words (title, excerpt, tags) and the feed's own title in the `blog` catalog. RSS gives the blog reach (readers,
 * aggregators) beyond social shares.
 */
const SITE = 'https://stonejs.dev'
const LOCALE = 'en'
const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const out = join(root, 'dist', 'blog', 'feed.xml')

const read = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'))
const data = read('app/data/blog.json')
const catalog = read(`app/views/blog/i18n/${LOCALE}/blog.json`)

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Published articles, newest first (the same day: by slug), with their words. */
const articles = data.posts
  .filter((post) => post.draft !== true)
  .sort((a, b) => (a.date === b.date ? a.slug.localeCompare(b.slug) : a.date < b.date ? 1 : -1))
  .map((post) => ({ ...post, ...catalog.posts[post.slug] }))

const items = articles.map((a) => `
    <item>
      <title>${esc(a.title)}</title>
      <link>${SITE}/blog/${a.slug}</link>
      <guid isPermaLink="true">${SITE}/blog/${a.slug}</guid>
      <pubDate>${new Date(`${a.date}T00:00:00Z`).toUTCString()}</pubDate>
      <description>${esc(a.excerpt)}</description>
      ${a.tags.map((t) => `<category>${esc(t)}</category>`).join('')}
    </item>`).join('')

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(catalog.feed.title)}</title>
    <link>${SITE}/blog</link>
    <atom:link href="${SITE}/blog/feed.xml" rel="self" type="application/rss+xml" />
    <description>${esc(catalog.feed.description)}</description>
    <language>${LOCALE}</language>${items}
  </channel>
</rss>
`

mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, xml, 'utf-8')
console.log(`RSS: wrote ${articles.length} item(s) to dist/blog/feed.xml`)
