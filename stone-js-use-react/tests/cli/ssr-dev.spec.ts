// @vitest-environment node
import net from 'node:net'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { forBrowserOnly, isListeningHttpServer, runSsrDevServer, SSR_DEV_PRINT_URLS_ENV } from '../../src/cli/ssr-dev'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'

/**
 * The development server of an application that has a server side, run for real: a temporary
 * project, a real Vite server in middleware mode, and an entry whose HTTP server stands for the
 * application's (the kernel answering through the real adapter is covered end to end by
 * `mixedApplication.spec.ts`).
 */
const sleep = async (ms: number): Promise<void> => await new Promise((resolve) => setTimeout(resolve, ms))

const freePort = async (): Promise<number> => {
  const probe = net.createServer()

  probe.listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const { port } = probe.address() as net.AddressInfo
  probe.close()
  await once(probe, 'close')

  return port
}

const get = async (port: number, path: string): Promise<{ status: number, body: string }> => {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, { signal: AbortSignal.timeout(10_000) })

  return { status: response.status, body: await response.text() }
}

const eventually = async <T>(what: string, check: () => Promise<T | undefined>, timeout = 20_000): Promise<T> => {
  const deadline = Date.now() + timeout

  while (Date.now() < deadline) {
    const value = await check().catch(() => undefined)
    if (value !== undefined) { return value }
    await sleep(100)
  }

  throw new Error(`Timed out waiting for ${what}`)
}

/** What the application does when it boots: a server that answers with what its module says. */
const entry = (port: number, { bootTime = 0, failToClose = false } = {}): string => `
import http from 'node:http'
import { message } from '../app/message.mjs'

globalThis.__boots = [...(globalThis.__boots ?? []), process.env.${SSR_DEV_PRINT_URLS_ENV}]
process.on('SIGTERM', () => {})

const server = http.createServer((request, response) => {
  response.setHeader('content-type', 'text/plain')
  response.end(message + ' ' + request.url)
})

${failToClose
  ? `const close = server.close.bind(server)
server.close = (...args) => {
  if (!globalThis.__closeFailed) { globalThis.__closeFailed = true; throw new Error('cannot close') }
  return close(...args)
}`
  : ''}

await new Promise((resolve) => setTimeout(resolve, ${bootTime}))
await new Promise((resolve) => server.listen(${port}, '127.0.0.1', resolve))

export const stone = server
`

describe('forBrowserOnly', () => {
  it('runs the plugin for the browser and does nothing on the server', async () => {
    const load = vi.fn(function (this: unknown, id: string) { return `loaded ${id}` })
    const plugin = forBrowserOnly({ name: 'test', load } as unknown as Plugin)
    const context = {} as any

    expect(plugin.name).toBe('test')
    expect(await (plugin.load as any).call(context, 'a.ts')).toBe('loaded a.ts')
    expect(await (plugin.load as any).call(context, 'a.ts', { ssr: false })).toBe('loaded a.ts')
    expect(await (plugin.load as any).call(context, 'a.ts', { ssr: true })).toBeUndefined()
    expect(load).toHaveBeenCalledTimes(2)
    expect(load.mock.contexts[0]).toBe(context)
  })
})

describe('isListeningHttpServer', () => {
  it('accepts a server that listens, and nothing else', async () => {
    const server = http.createServer()

    expect(isListeningHttpServer(server)).toBe(false)

    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    expect(isListeningHttpServer(server)).toBe(true)

    server.close()
    await once(server, 'close')

    expect(isListeningHttpServer(undefined)).toBe(false)
    expect(isListeningHttpServer({})).toBe(false)
    expect(isListeningHttpServer({ listeners: () => [], close: () => {}, listening: false })).toBe(false)
    expect(isListeningHttpServer({ listeners: () => [], listening: true })).toBe(false)
  })
})

describe('runSsrDevServer', () => {
  vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

  const original = process.cwd()
  let dir: string
  let port: number
  let closers: Array<() => Promise<unknown>>
  let messages: string[]

  const logger = (): any => ({
    info: (message: string) => { messages.push(message) },
    warn: (message: string) => { messages.push(message) },
    warnOnce: (message: string) => { messages.push(message) },
    error: (message: string) => { messages.push(message) },
    clearScreen: () => {},
    hasErrorLogged: () => false,
    hasWarned: false
  })

  /** Writes a file of the project, creating its folder. */
  const write = (file: string, content: string): void => {
    mkdirSync(join(dir, file, '..'), { recursive: true })
    writeFileSync(join(dir, file), content)
  }

  /**
   * Changes a source until the change has the outcome expected.
   *
   * A watcher is set up asynchronously, and a change made before it is ready is not reported: a
   * person editing a file is never that fast, a test is. The same content is written again, which
   * is a change each time, if the outcome does not show.
   */
  const changeUntil = async <T>(file: string, content: string, outcome: () => Promise<T | undefined>): Promise<T> => {
    const deadline = Date.now() + 25_000

    while (Date.now() < deadline) {
      write(file, content)

      // Long enough for a reload to run its course before the change is made again.
      const settled = Date.now() + 3000
      while (Date.now() < settled) {
        const result = await outcome().catch(() => undefined)
        if (result !== undefined) { return result }
        await sleep(100)
      }
    }

    throw new Error(`Timed out waiting for the change of ${file}`)
  }

  /** The outcome of a change that is served: the application answers with this body. */
  const answers = (expected: string) => async (): Promise<string | undefined> => {
    const { body } = await get(port, '/')
    return body === expected ? body : undefined
  }

  /** Starts the development server of the project, and stops it when the test is over. */
  const run = async (config = {}): Promise<{ close: () => Promise<unknown> }> => {
    const server = await runSsrDevServer({ customLogger: logger(), ...config })

    closers.push(async () => await server.close())

    return server
  }

  beforeEach(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'stone-ssr-dev-')))
    closers = []
    messages = []
    process.chdir(dir)
    delete (globalThis as any).__boots
    delete (globalThis as any).__closeFailed

    write('package.json', '{ "name": "app", "type": "module" }')
    write('.stone/index.html', '<!doctype html><html><head><!--app-head--></head><body><div id="root"><!--app-html--></div></body></html>')
    write('app/message.mjs', "export const message = 'first'\n")
    write('public/hello.txt', 'a public file')
  })

  afterEach(async () => {
    await Promise.all(closers.map(async (close) => await close()))
    process.chdir(original)
    rmSync(dir, { recursive: true, force: true })
  })

  beforeAll(async () => {
    port = await freePort()
  })

  it('refuses to start without the entry the CLI generates', async () => {
    await expect(runSsrDevServer()).rejects.toThrow('.stone/server.dev')
  })

  it('serves the application, and Vite for the client, from one port', async () => {
    write('.stone/server.dev.mjs', entry(port))
    await run()

    const page = await get(port, '/anything?x=1')

    // The application answers what is not Vite's.
    expect(page).toEqual({ status: 200, body: 'first /anything?x=1' })
    // Vite answers what is its own: its client, and the project's `public/` folder.
    expect((await get(port, '/@vite/client')).status).toBe(200)
    expect(await get(port, '/hello.txt')).toEqual({ status: 200, body: 'a public file' })
  })

  it('hands the template the pages are rendered into the client Vite serves', async () => {
    write('.stone/server.dev.mjs', entry(port))
    await run()

    const template = readFileSync(join(dir, '.stone/template.dev.mjs'), 'utf-8')

    expect(template).toMatch(/^export const indexHtmlTemplate = ".*"\n$/)
    expect(template).toContain('/@vite/client')
    // The markers the renderer fills in are left alone.
    expect(template).toContain('<!--app-html-->')
    expect(template).toContain('<!--app-head-->')
  })

  it('loads the server side again when a source changes, and never holds the port twice', async () => {
    write('.stone/server.dev.mjs', entry(port))
    await run()

    expect((await get(port, '/')).body).toBe('first /')

    const listeners = process.listenerCount('SIGTERM')

    expect(await changeUntil('app/message.mjs', "export const message = 'second'\n", answers('second /'))).toBe('second /')
    await changeUntil('app/message.mjs', "export const message = 'third'\n", answers('third /'))

    // The first boot says where the application is; a reload does not say it again.
    const boots = (globalThis as any).__boots as string[]

    expect(boots.length).toBeGreaterThanOrEqual(3)
    expect(boots[0]).toBe('true')
    expect(boots.slice(1).every((boot) => boot === 'false')).toBe(true)
    // What a boot leaves on the process is taken off with the server it belonged to.
    expect(process.listenerCount('SIGTERM')).toBe(listeners)
  })

  it('ignores a change that is not a source of the server', async () => {
    write('.stone/server.dev.mjs', entry(port))
    await run()

    write('app/notes.md', 'not code')
    await sleep(600)

    expect((await get(port, '/')).body).toBe('first /')
    expect((globalThis as any).__boots).toEqual(['true'])
  })

  it('says why the application could not start, and starts it when the source is fixed', async () => {
    write('app/message.mjs', "throw new Error('the source is broken')\n")
    write('.stone/server.dev.mjs', entry(port))
    await run()

    expect(messages.join('\n')).toContain('The application could not start')
    expect(messages.join('\n')).toContain('the source is broken')
    expect(messages.join('\n')).toContain('Waiting for a change')
    await expect(get(port, '/')).rejects.toThrow()

    expect(await changeUntil('app/message.mjs', "export const message = 'fixed'\n", answers('fixed /'))).toBe('fixed /')
  })

  it('keeps waiting when the change that follows is broken too, and when a file is removed', async () => {
    write('app/extra.mjs', "export const extra = 'x'\n")
    write('app/message.mjs', "import { extra } from './extra.mjs'\nexport const message = extra\n")
    write('.stone/server.dev.mjs', entry(port))
    await run()

    expect((await get(port, '/')).body).toBe('x /')

    await changeUntil('app/message.mjs', "export const message = 'broken' +\n", async () => {
      return messages.join('\n').includes('The application could not start') ? true : undefined
    })

    rmSync(join(dir, 'app/extra.mjs'))

    expect(await changeUntil('app/message.mjs', "export const message = 'recovered'\n", answers('recovered /'))).toBe('recovered /')
  })

  it('reloads once more, not once per change, when changes keep coming during a reload', async () => {
    // The application takes more than a second to boot: the whole burst arrives during one reload.
    write('.stone/server.dev.mjs', entry(port, { bootTime: 1200 }))
    await run()
    const boots = (): number => ((globalThis as any).__boots as string[]).length

    await changeUntil('app/message.mjs', "export const message = 'v2'\n", async () => boots() > 1 ? true : undefined)

    for (const version of ['v3', 'v4', 'v5']) {
      write('app/message.mjs', `export const message = '${version}'\n`)
      await sleep(100)
    }

    expect(await eventually('the last change to be served', answers('v5 /'))).toBe('v5 /')
    // The first boot, the reload under way, and the one more all those changes asked for.
    expect(boots()).toBe(3)
  })

  it('says so when the application could not be restarted, and goes on', async () => {
    write('.stone/server.dev.mjs', entry(port, { failToClose: true }))
    await run()

    await changeUntil('app/message.mjs', "export const message = 'changed'\n", async () => {
      return messages.join('\n').includes('The application could not restart') ? true : undefined
    })

    expect(messages.join('\n')).toContain('cannot close')

    // The server it could not close is still the one that answers; the next change is served.
    expect(await changeUntil('app/message.mjs', "export const message = 'again'\n", answers('again /'))).toBe('again /')
  })

  it('says why the application could not start even when what was thrown is not an error', async () => {
    write('app/message.mjs', "throw 'plain text'\n")
    write('.stone/server.dev.mjs', entry(port))
    await run()

    expect(messages.join('\n')).toContain('The application could not start: plain text')
  })

  it('can be stopped while it waits for the application to be fixed', async () => {
    write('app/message.mjs', "throw new Error('the source is broken')\n")
    write('.stone/server.dev.mjs', entry(port))
    const server = await run()

    await expect(server.close()).resolves.toBeUndefined()
  })

  it('runs with the configuration of the project and of the builder as they are', async () => {
    write('.stone/server.dev.mjs', entry(port))
    // The project's own Vite configuration replaces the default one, and the builder's settings
    // can leave out what the defaults say: neither is an error.
    write('vite.config.mjs', "export default { ssr: { noExternal: ['nothing-at-all'] } }\n")
    write('stone.config.mjs', 'export default { browser: { excludedModules: undefined } }\n')
    await run()

    expect((await get(port, '/')).body).toBe('first /')
  })

  it('runs with the configuration of the project when it says nothing about the server', async () => {
    write('.stone/server.dev.mjs', entry(port))
    write('vite.config.mjs', 'export default {}\n')
    const server = await runSsrDevServer()

    closers.push(async () => await server.close())

    expect((await get(port, '/')).body).toBe('first /')
  })

  it('reports a client module that does not compile, and leaves the request to the application', async () => {
    write('.stone/server.dev.mjs', entry(port))
    write('.stone/broken.ts', 'export const x: = ;\n')
    await run()

    // Vite reports it, to the log and to the browser's overlay, and does not answer for it.
    const response = await get(port, '/broken.ts')

    expect(response).toEqual({ status: 200, body: 'first /broken.ts' })
    expect(messages.join('\n')).toContain('broken.ts')
  })

  it('serves the client only when the entry is not an HTTP server', async () => {
    const client = await freePort()

    write('.stone/server.dev.mjs', 'export const stone = { not: "a server" }\n')
    const server = await run({ server: { port: client, host: '127.0.0.1' }, root: join(dir, '.stone'), publicDir: join(dir, 'public') })

    expect(messages.join('\n')).toContain('serving the client only')
    expect((await get(client, '/hello.txt')).body).toBe('a public file')
    await server.close()
  })

  it('stops the application and Vite with the server', async () => {
    write('.stone/server.dev.mjs', entry(port))
    const server = await run()

    await server.close()

    await expect(get(port, '/')).rejects.toThrow()
    expect(existsSync(join(dir, '.stone/template.dev.mjs'))).toBe(true)
  })

  it('waits for a reload that is under way before it stops, and does not start another', async () => {
    write('.stone/server.dev.mjs', entry(port, { bootTime: 600 }))
    const server = await run()
    const boots = (): number => ((globalThis as any).__boots as string[]).length

    // Stopped while the application loads again, and after one more change came in.
    await changeUntil('app/message.mjs', "export const message = 'again'\n", async () => boots() > 1 ? true : undefined)
    write('app/message.mjs', "export const message = 'and again'\n")
    await sleep(300)
    await server.close()

    await expect(get(port, '/')).rejects.toThrow()
    expect(boots()).toBe(2)
  })
})
