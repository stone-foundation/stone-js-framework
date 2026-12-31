import { swaggerUiHtml } from '../src/serve'

/** What the page puts in each tag that loads something from the CDN. */
const tag = (html: string, pattern: RegExp): string => String(html.match(pattern)?.[0])

describe('swaggerUiHtml', () => {
  it('renders a page pointing at the spec URL with a default title', () => {
    const html = swaggerUiHtml('/openapi.json')
    expect(html).toContain('swagger-ui')
    expect(html).toContain('"/openapi.json"')
    expect(html).toContain('<title>API Documentation</title>')
  })

  it('honours a custom title (escaped) and version', () => {
    const html = swaggerUiHtml('/spec', { title: 'Stone <Lab>', version: '4' })
    expect(html).toContain('<title>Stone &lt;Lab&gt;</title>')
    expect(html).toContain('swagger-ui-dist@4')
  })
})

describe('what the page loads from the CDN is the file it was written against', () => {
  it('loads an exact release, not a major that moves under it', () => {
    const html = swaggerUiHtml('/openapi.json')

    expect(html).toMatch(/unpkg\.com\/swagger-ui-dist@5\.\d+\.\d+\/swagger-ui-bundle\.js/)
    expect(html).not.toContain('swagger-ui-dist@5/')
  })

  it('pins the script with a digest, fetched the way a digest can be checked', () => {
    // A script from a CDN runs with the page's origin, on a page that describes every route of the
    // API. Without a digest, whoever controls the CDN (or its account on the registry) controls the
    // explorer, and with it what the page does with the visitor's session.
    const script = tag(swaggerUiHtml('/openapi.json'), /<script src="[^"]*swagger-ui-bundle\.js"[^>]*>/)

    expect(script).toMatch(/integrity="sha384-[A-Za-z0-9+/]{64}"/)
    // `crossorigin` is what lets the browser read the response to check it.
    expect(script).toContain('crossorigin="anonymous"')
  })

  it('pins the stylesheet the same way', () => {
    const link = tag(swaggerUiHtml('/openapi.json'), /<link rel="stylesheet"[^>]*>/)

    expect(link).toMatch(/integrity="sha384-[A-Za-z0-9+/]{64}"/)
    expect(link).toContain('crossorigin="anonymous"')
  })

  it('gives the script and the stylesheet different digests: each is the digest of its own file', () => {
    const html = swaggerUiHtml('/openapi.json')
    const digests = [...html.matchAll(/integrity="(sha384-[^"]+)"/g)].map((match) => match[1])

    expect(digests).toHaveLength(2)
    expect(new Set(digests).size).toBe(2)
  })

  it('does not claim a digest for a release it has none for: a wrong one would stop the page loading', () => {
    // An application that names its own version chose it, and the digest of another release does not
    // match its files. Better no digest, as before, than a page that does not load.
    for (const version of ['4', '5', '5.0.0', '__proto__', 'constructor']) {
      const html = swaggerUiHtml('/openapi.json', { version })

      expect(html).toContain(`swagger-ui-dist@${version}/swagger-ui-bundle.js`)
      expect(html, version).not.toContain('integrity=')
    }
  })
})
