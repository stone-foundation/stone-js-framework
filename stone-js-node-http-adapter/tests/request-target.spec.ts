import net from 'node:net'
import { ILogger } from '@stone-js/core'
import { RunningApp, serveHandler } from './helpers/serveApp'

/**
 * Writes the bytes of a request on a real socket and returns what the server answered. `fetch` and
 * `http.request` rewrite a request target and refuse a Host that is not a host, and those are the very
 * things these tests send, so the request line is written by hand.
 */
const exchange = async (port: number, request: string): Promise<{ status: number, body: string }> => {
  return await new Promise((resolve, reject) => {
    let raw = ''
    const socket = net.connect(port, '127.0.0.1', () => { socket.write(request) })
    socket.on('data', (chunk) => { raw += String(chunk) })
    socket.on('error', reject)
    socket.on('close', () => {
      resolve({ status: Number(/^HTTP\/1\.[01] (\d{3})/.exec(raw)?.[1]), body: raw.split('\r\n\r\n').slice(1).join('\r\n\r\n') })
    })
    setTimeout(() => { socket.destroy() }, 1500)
  })
}

const get = (target: string, headers: string = 'Host: localhost\r\n', version: string = '1.1'): string =>
  `GET ${target} HTTP/${version}\r\n${headers}Connection: close\r\n\r\n`

describe('the request line is the path of the request, never a host', () => {
  let app: RunningApp | undefined
  let reached: Array<Record<string, string>>
  let infos: string[]
  let errors: string[]

  const logger = {
    info: (message: string) => { infos.push(message) },
    error: (message: string) => { errors.push(message) },
    debug: () => {},
    warn: () => {},
    trace: () => {}
  } as unknown as ILogger

  const portOf = (running: RunningApp): number => Number(new URL(running.url).port)

  /** An application that records what each request it receives looks like to the handler. */
  const serve = async (trusted: string[] = []): Promise<number> => {
    reached = []
    infos = []
    errors = []
    app = await serveHandler(
      (event: any) => {
        reached.push({ href: event.url.href, host: event.host, hostname: event.hostname, pathname: event.pathname, path: event.path })
        return reached[reached.length - 1]
      },
      {
        configure: (blueprint) => {
          blueprint.set('stone.logger.resolver', () => logger)
          trusted.length > 0 && blueprint.set('stone.http.hosts.trusted', trusted)
        }
      }
    )
    return portOf(app)
  }

  afterEach(async () => {
    await app?.stop()
    app = undefined
  })

  it('keeps the port the client wrote in the Host header, in the url and in the host', async () => {
    const port = await serve()

    const { status } = await exchange(port, get('/a?b=1', 'Host: localhost:8080\r\n'))

    expect(status).toBe(200)
    expect(reached).toEqual([{
      href: 'http://localhost:8080/a?b=1',
      host: 'localhost:8080',
      hostname: 'localhost',
      pathname: '/a',
      path: '/a?b=1'
    }])
  })

  it('writes no port when the client wrote none, or the default port of the scheme', async () => {
    const port = await serve()

    await exchange(port, get('/a'))
    await exchange(port, get('/b', 'Host: localhost:80\r\n'))

    expect(reached.map(({ href, host }) => ({ href, host }))).toEqual([
      { href: 'http://localhost/a', host: 'localhost' },
      { href: 'http://localhost/b', host: 'localhost' }
    ])
  })

  it('keeps the port of an IPv6 literal, and the brackets', async () => {
    const port = await serve()

    await exchange(port, get('/a', 'Host: [::1]:3000\r\n'))

    expect(reached[0]).toMatchObject({ href: 'http://[::1]:3000/a', host: '[::1]:3000', hostname: '[::1]' })
  })

  it('refuses a port that is not one, instead of writing it into the address', async () => {
    const port = await serve()

    expect((await exchange(port, get('/a', 'Host: localhost:99999\r\n'))).status).toBe(400)
    expect(reached).toEqual([])
  })

  it.each([
    ['a double slash, which would read the first segment as a host', '//evil.example/x'],
    ['a backslash, which a URL parser reads as a slash', '/\\evil.example/x'],
    ['the absolute form, for another host', 'http://evil.example/x'],
    ['the absolute form, for another scheme', 'https://localhost/x'],
    ['a scheme that is not a web one', 'ftp://localhost/x'],
    ['a scheme with no host at all', 'javascript:alert(1)'],
    ['an absolute form carrying credentials', 'http://user:secret@localhost/x']
  ])('answers 400 and runs no handler for %s', async (_label, target) => {
    const port = await serve()

    const { status } = await exchange(port, get(target))

    expect(status).toBe(400)
    expect(reached).toEqual([])
  })

  it('does not let the request line replace the host that stone.http.hosts.trusted checked', async () => {
    // Measured before the fix: `GET //evil.example/x` with `Host: app.example.com` reached the handler
    // as `http://evil.example/x`, with the host `evil.example`, a host nobody had trusted. The same
    // for the absolute form.
    const port = await serve(['app.example.com'])

    for (const target of ['//evil.example/x', 'http://evil.example/x']) {
      const { status } = await exchange(port, get(target, 'Host: app.example.com\r\n'))
      expect.soft(status, target).toBe(400)
    }

    expect(reached).toEqual([])

    // What is trusted still gets in, and what is not is still refused.
    expect((await exchange(port, get('/x', 'Host: app.example.com\r\n'))).status).toBe(200)
    expect((await exchange(port, get('/x', 'Host: evil.example\r\n'))).status).toBe(400)
    expect(reached.map(({ host }) => host)).toEqual(['app.example.com'])
  })

  it('serves the path of an absolute form that names the host of the request, and nothing else of it', async () => {
    const port = await serve()

    const { status } = await exchange(port, get('http://localhost/x?y=1', 'Host: localhost\r\n'))

    expect(status).toBe(200)
    expect(reached[0]).toMatchObject({ href: 'http://localhost/x?y=1', pathname: '/x' })
  })

  it('keeps an ordinary path that merely contains slashes or a colon', async () => {
    const port = await serve()

    await exchange(port, get('/a//b/c:d?u=http://evil.example/'))

    expect(reached[0]).toMatchObject({ host: 'localhost', pathname: '/a//b/c:d', path: '/a//b/c:d?u=http://evil.example/' })
  })

  it('writes why it refused, at the info level, and keeps the stack of a client mistake out of the error log', async () => {
    const port = await serve()

    await exchange(port, get('//evil.example/x'))

    expect(infos.some((line) => /request target/i.test(line) && line.includes('//evil.example/x'))).toBe(true)
    expect(errors).toEqual([])
  })

  it('answers a request with no Host, as HTTP/1.0 allows, from the address it listens on, never from "undefined"', async () => {
    // Measured before the fix: the host was the text `undefined`, and the URL `http://undefined/x`.
    const port = await serve()

    const { status } = await exchange(port, 'GET /x HTTP/1.0\r\n\r\n')

    expect(status).toBe(200)
    expect(reached[0]).toMatchObject({ href: `http://127.0.0.1:${port}/x`, host: `127.0.0.1:${port}`, pathname: '/x' })
  })

  it('does not take the address it listens on for a trusted host, when the application listed the hosts it trusts', async () => {
    const port = await serve(['app.example.com'])

    const { status } = await exchange(port, 'GET /x HTTP/1.0\r\n\r\n')

    expect(status).toBe(400)
    expect(reached).toEqual([])
  })

  it('answers 400 to an HTTP/1.1 request with no Host, which the protocol forbids', async () => {
    const port = await serve()

    const { status } = await exchange(port, 'GET /x HTTP/1.1\r\nConnection: close\r\n\r\n')

    expect(status).toBe(400)
    expect(reached).toEqual([])
  })
})
