// @vitest-environment node
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const root = vi.hoisted(() => ({ dir: '' }))

vi.mock('@stone-js/filesystem', async (mod) => ({
  ...(await mod<any>()),
  distPath: (...paths: string[]) => [root.dir, 'dist', ...paths].join('/'),
  basePath: (...paths: string[]) => [root.dir, ...paths].join('/'),
  buildPath: (...paths: string[]) => [root.dir, '.stone', ...paths].join('/')
}))

/**
 * No process is mocked here. A real Node process binds a real address and announces it the way the
 * adapter does, and the real crawler has to reach it: the one thing a mocked `fetch` cannot tell.
 */
describe('SSG against a real server bound to the address the application declared', () => {
  beforeEach(() => {
    root.dir = mkdtempSync(join(tmpdir(), 'stone-ssg-address-'))
    mkdirSync(join(root.dir, 'dist'))
    // A server bound to IPv4 loopback only, as `@NodeHttp({ default: true, url: 'http://127.0.0.1:...' })`
    // makes the adapter, announcing itself with the adapter's own banner.
    writeFileSync(join(root.dir, 'dist', 'server.mjs'), `
      import { createServer } from 'node:http'
      const server = createServer((request, response) => { response.end('<html>' + request.url + '</html>') })
      server.listen(0, '127.0.0.1', () => {
        console.log('\\n  ➜  Local:    http://127.0.0.1:' + server.address().port + '/\\n  ➜  Press CTRL+C to stop\\n')
      })
    `)
    // What an IPv6-first Linux machine does: no second chance on the other address family.
    net.setDefaultAutoSelectFamily(false)
  })

  afterEach(() => {
    net.setDefaultAutoSelectFamily(true)
    rmSync(root.dir, { recursive: true, force: true })
  })

  it('reaches it, and writes the page it answered', async () => {
    const { GenerateStaticSiteMiddleware } = await import('../../src/cli/ReactBuildMiddleware')
    const info = vi.fn()
    const blueprint: any = {
      get: (key: string, fallback: unknown) => ({
        'stone.builder.output': 'server.mjs',
        'stone.builder.ssg.routes': ['/about']
      } as Record<string, unknown>)[key] ?? fallback
    }

    await GenerateStaticSiteMiddleware({ blueprint, commandOutput: { info } } as any, async (context: any) => context.blueprint)

    expect(info).toHaveBeenCalledWith(expect.stringContaining('Pre-rendered 1 route'))
    expect(readFileSync(join(root.dir, 'dist', 'about', 'index.html'), 'utf-8')).toBe('<html>/about</html>')
  })

  it('reaches an application that declared printUrls: false, which is silent unless a tool asks', async () => {
    // `@NodeHttp({ url: 'http://127.0.0.1:...', printUrls: false })`. The adapter keeps the application's
    // word everywhere except for a process a tool started and asked, through the environment, to say
    // where it listens: the crawl learns the address from that line and from nothing else. A crawl that
    // could not ask waited out its timeout and then fetched the CLI's own default, `localhost:8080`,
    // which is not where the application declared itself to be.
    writeFileSync(join(root.dir, 'dist', 'server.mjs'), `
      import { createServer } from 'node:http'
      const asked = ['true', '1'].includes(process.env.STONE_PRINT_URLS ?? '')
      const server = createServer((request, response) => { response.end('<html>' + request.url + '</html>') })
      server.listen(0, '127.0.0.1', () => {
        if (asked) { console.log('\\n  ➜  Local:    http://127.0.0.1:' + server.address().port + '/\\n') }
      })
    `)
    const { GenerateStaticSiteMiddleware } = await import('../../src/cli/ReactBuildMiddleware')
    const info = vi.fn()
    const blueprint: any = {
      get: (key: string, fallback: unknown) => ({
        'stone.builder.output': 'server.mjs',
        'stone.builder.ssg.routes': ['/about']
      } as Record<string, unknown>)[key] ?? fallback
    }

    await GenerateStaticSiteMiddleware({ blueprint, commandOutput: { info } } as any, async (context: any) => context.blueprint)

    expect(readFileSync(join(root.dir, 'dist', 'about', 'index.html'), 'utf-8')).toBe('<html>/about</html>')
  }, 15_000)
})
