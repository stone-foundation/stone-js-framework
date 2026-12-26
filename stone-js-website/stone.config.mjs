import { readFileSync } from 'node:fs'
import { defineBuilderConfig } from '@stone-js/cli'

/** A JSON file the app itself reads: the build derives the routes to pre-render from the same data, so a page exists in one place only. */
const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))

/** Every page of the documentation, from the site map (`app/data/docs.json`). */
const docs = read('./app/data/docs.json').sections.flatMap((section) => section.items).filter((page) => page.soon !== true).map((page) => page.path)

/** Every published article of the blog, from `app/data/blog.json` (a draft is not pre-rendered). */
const blog = read('./app/data/blog.json').posts.filter((post) => post.draft !== true).map((post) => `/blog/${post.slug}`)

/**
 * Zero-config by design, except where the site is special.
 *
 * The rendering strategy is deduced from the stacked adapters (browser + node-http, so SSR), and SSG is selected per
 * build with the `--ssg` flag (see the `build` script), exactly like ssr / spa / sor. The routes to pre-render are
 * derived from the app's own page routes. A page with a fixed path needs nothing here; the documentation and the blog
 * are each one page class (`/docs/:section/:slug`, `/blog/:slug`) serving the entries listed in their data file, so those
 * paths are named once, from that data.
 */
export default defineBuilderConfig({
  ssg: {
    routes: [...docs, ...blog]
  }
})
