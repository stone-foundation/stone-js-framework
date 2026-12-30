import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

/**
 * The whole application, booted in memory and asked real questions.
 *
 * Nothing is mocked and nothing is listed: `createTestApp()` discovers `app/**`, and each event goes
 * through the same kernel production runs. This starter is about what a server-rendered page puts in
 * its `<head>` (title template, Open Graph, Twitter card, JSON-LD, canonical) and about the `@img`
 * asset alias, so that is what these tests read back from the HTML a visitor, or a crawler, receives.
 *
 * `stone test` is given the same aliases as the build in `stone.config.mjs`. Without them the first
 * test would fail while the pages are being discovered.
 */

/** The `content` of the first `<meta>` tag whose `property` or `name` attribute is `key`. */
const meta = (html: string, key: string): string | undefined =>
  html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`))?.[1]

/** The JSON-LD document embedded in the page. */
const jsonLd = (html: string): Record<string, unknown> =>
  JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)?.[1] ?? 'null')

describe('Home page', () => {
  it('server-renders the page and its head', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/' }))
    const html = response.html()

    expect(response.statusCode).toBe(200)
    // The title template is `%s <separator> Stone.js Showcase`: the page title is `Home`.
    expect(html).toMatch(/<title>Home .+ Stone\.js Showcase<\/title>/)
    expect(meta(html, 'description')).toContain('Continuum Architecture showcase')
    expect(html).toContain('<link rel="canonical" href="https://showcase.stonejs.dev/">')
    expect(meta(html, 'robots')).toBe('index, follow')
    // The body is rendered on the server too, not left to the browser.
    expect(html).toContain('Write your domain once. Stone.js applies the context.')
  })

  it('carries Open Graph, with a structured image, and a Twitter card', async () => {
    const app = await createTestApp()

    const html = (await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/' }))).html()

    expect(meta(html, 'og:type')).toBe('website')
    expect(meta(html, 'og:site_name')).toBe('Stone.js Showcase')
    expect(meta(html, 'og:image')).toBe('https://showcase.stonejs.dev/og.png')
    expect(meta(html, 'og:image:width')).toBe('1200')
    expect(meta(html, 'og:image:height')).toBe('630')
    expect(meta(html, 'twitter:card')).toBe('summary_large_image')
    expect(meta(html, 'twitter:site')).toBe('@stonejs')
  })

  it('carries JSON-LD structured data', async () => {
    const app = await createTestApp()

    const html = (await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/' }))).html()

    expect(jsonLd(html)).toEqual({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Stone.js Showcase',
      url: 'https://showcase.stonejs.dev/'
    })
  })

  it('resolves the logo imported through the `@img` alias', async () => {
    const app = await createTestApp()

    const html = (await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/' }))).html()

    // The import resolved to the file in `assets/images`: the test runner inlines a small SVG as a
    // data URI, a build emits a URL. Either way the `src` is not empty and is not the alias itself.
    const src = html.match(/<img class="mark" src="([^"]+)"/)?.[1]
    expect(src).toBeDefined()
    expect(src).not.toContain('@img')
  })
})

describe('Blog post page', () => {
  it('builds its head from the data its handler loaded', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/blog/hello-world' }))
    const html = response.html()

    expect(response.statusCode).toBe(200)
    expect(html).toMatch(/<title>Hello, Continuum .+ Stone\.js Blog<\/title>/)
    expect(meta(html, 'og:type')).toBe('article')
    expect(meta(html, 'og:image')).toBe('https://showcase.stonejs.dev/covers/hello-world.png')
    expect(html).toContain('<link rel="canonical" href="https://showcase.stonejs.dev/blog/hello-world">')
    expect(jsonLd(html)).toMatchObject({ '@type': 'Article', headline: 'Hello, Continuum' })
  })

  it('follows the route: another slug gives another canonical URL and cover', async () => {
    const app = await createTestApp()

    const html = (await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/blog/second-post' }))).html()

    expect(html).toContain('<link rel="canonical" href="https://showcase.stonejs.dev/blog/second-post">')
    expect(meta(html, 'og:image')).toBe('https://showcase.stonejs.dev/covers/second-post.png')
  })
})

describe('Unknown route', () => {
  it('answers 404', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/nope' }))

    expect(response.statusCode).toBe(404)
  })
})
