/**
 * Options for {@link swaggerUiHtml}.
 */
export interface SwaggerUiOptions {
  /** Document title. */
  title?: string
  /**
   * The `swagger-ui-dist` release served from the CDN. Defaults to the exact release this module was
   * written against, which is loaded with its integrity digest (`integrity` and `crossorigin` on the
   * script and the stylesheet), so the browser refuses a file that is not that release.
   *
   * Naming another release or a major (`'5'`) is yours to decide, and it loads without a digest: a
   * digest belongs to one release's files, and a wrong one would stop the page from loading.
   */
  version?: string
  /**
   * Where the explorer loads the document from, when it is not the route this module serves.
   *
   * Normally unnecessary: the URL is asked of the router, so a prefix is accounted for. State it for a
   * document published elsewhere, behind a CDN path or on another host.
   */
  specUrl?: string
}

/**
 * The release of `swagger-ui-dist` the page loads when the application names none.
 *
 * Exact, because a digest belongs to one release's files: `@5` is whatever `5.x` the registry holds
 * today, and a digest of it would stop matching at the next release.
 */
const PINNED_VERSION = '5.36.0'

/**
 * The `sha384` digests of the two files the page loads, for each release this module knows them for.
 *
 * Taken from the registry tarball of the release (its own `dist.integrity` is checked against the
 * download) and identical to what the CDN serves. To move to another release: download
 * `swagger-ui-dist@<version>` from the registry, then for each of `swagger-ui-bundle.js` and
 * `swagger-ui.css` run `openssl dgst -sha384 -binary <file> | openssl base64 -A`, and prefix the
 * result with `sha384-`.
 */
const DIGESTS = new Map<string, { script: string, style: string }>([
  [PINNED_VERSION, {
    script: 'sha384-fUpRgC19yPykTqzdrUbdAg8NTiu16NEKf9U12J+IJWCg8/1mEI8f2+PEIz60Wyd+',
    style: 'sha384-z/AtSaOHGn5MJ5auAHXUypohywlIWLBZo1jeGmhdpVIbCnFhxAH92cwdV41oyINc'
  }]
])

/**
 * Renders a self-contained Swagger UI HTML page that loads a spec from `specUrl`.
 *
 * Return it from an HTML route (e.g. `GET /docs`) while another route serves the JSON document
 * (`OpenApiGenerator.build()`), for a zero-build API explorer.
 *
 * @param specUrl - The URL of the OpenAPI JSON document.
 * @param options - Rendering options.
 * @returns The HTML page.
 */
export function swaggerUiHtml (specUrl: string, options: SwaggerUiOptions = {}): string {
  const title = options.title ?? 'API Documentation'
  const version = options.version ?? PINNED_VERSION
  const base = `https://unpkg.com/swagger-ui-dist@${version}`
  // `crossorigin` is what lets the browser read the response to check it against the digest.
  const digests = DIGESTS.get(version)
  const styleIntegrity = digests === undefined ? '' : ` integrity="${digests.style}" crossorigin="anonymous"`
  const scriptIntegrity = digests === undefined ? ' crossorigin' : ` integrity="${digests.script}" crossorigin="anonymous"`

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="${base}/swagger-ui.css"${styleIntegrity} />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="${base}/swagger-ui-bundle.js"${scriptIntegrity}></script>
  <script>
    window.ui = SwaggerUIBundle({
      url: ${JSON.stringify(specUrl)},
      dom_id: '#swagger-ui',
      deepLinking: true
    })
  </script>
</body>
</html>`
}

/**
 * Escapes a string for safe HTML interpolation.
 *
 * @param value - The value.
 * @returns The escaped string.
 */
function escapeHtml (value: string): string {
  /* v8 ignore next -- the `?? c` fallback is unreachable: the regex only matches mapped chars. @preserve */
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c))
}
