// @vitest-environment node
import { SCRIPT_ADDRESS, unknownScriptVitePlugin } from '../../src/cli/UnknownScriptVitePlugin'

describe('unknownScriptVitePlugin', () => {
  /**
   * Install the plugin on a server that keeps what it registers, and give back the middleware it
   * runs once Vite's own are done.
   *
   * @returns The middleware.
   */
  const middleware = (): (req: any, res: any, next: () => void) => void => {
    let registered: any
    const server = { middlewares: { use: (handler: any) => { registered = handler } } }
    const post = (unknownScriptVitePlugin().configureServer as any)(server)

    // Registered after Vite's own middleware: the hook hands back a function that Vite calls then.
    expect(registered).toBeUndefined()
    post()
    return registered
  }

  /**
   * Run a request through the middleware.
   *
   * @param req - The request.
   * @returns What the middleware did with it.
   */
  const run = (req: { originalUrl?: string, url?: string }): { status?: number, ended: boolean, passed: boolean } => {
    const res: { statusCode?: number, ended: boolean, end: () => void } = { ended: false, end: () => { res.ended = true } }
    let passed = false

    middleware()(req, res, () => { passed = true })

    return { status: res.statusCode, ended: res.ended, passed }
  }

  it('answers 404 to the address of a script, read from the address that was asked for', () => {
    // By the time it runs Vite has rewritten `url` to the application shell, `originalUrl` is the ask.
    expect(run({ originalUrl: '/nonexistent.js', url: '/index.html' })).toEqual({ status: 404, ended: true, passed: false })
    expect(run({ originalUrl: '/fr/nope.tsx?v=1', url: '/index.html' })).toEqual({ status: 404, ended: true, passed: false })
  })

  it('reads the url when there is no original one', () => {
    expect(run({ url: '/x/y.mjs' })).toEqual({ status: 404, ended: true, passed: false })
  })

  it('leaves every other address to the application shell', () => {
    expect(run({ originalUrl: '/fr/about', url: '/index.html' })).toEqual({ status: undefined, ended: false, passed: true })
    expect(run({ originalUrl: '/missing.css', url: '/index.html' })).toEqual({ status: undefined, ended: false, passed: true })
    expect(run({})).toEqual({ status: undefined, ended: false, passed: true })
  })

  it('counts a script by its extension, whatever the case', () => {
    for (const address of ['/a.ts', '/a.TSX', '/a.js', '/a.mjs', '/a.jsx', '/a.mjsx']) {
      expect(SCRIPT_ADDRESS.test(address)).toBe(true)
    }

    for (const address of ['/a.css', '/a.json', '/a.js.map', '/a.jsonp', '/js']) {
      expect(SCRIPT_ADDRESS.test(address)).toBe(false)
    }
  })
})
