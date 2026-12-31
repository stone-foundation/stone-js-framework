import { jsonHttpResponse } from '@stone-js/http-core'
import { serveFetch, serveCloudflare } from '../src/serve'

/**
 * An app whose start-up fails until `ready` is true: an `onStart` hook that needs something
 * (a database, a remote config) that is not there yet on the first cold start.
 */
function flakyApp (state: { ready: boolean, starts: number }): any {
  return {
    blueprint: {
      stone: {
        lifecycleHooks: {
          onStart: [() => {
            state.starts++
            if (!state.ready) { throw new Error('the database is not reachable yet') }
          }]
        },
        kernel: { eventHandler: () => jsonHttpResponse({ ok: true }, 200) }
      }
    }
  }
}

describe('a start-up that fails once', () => {
  it('is tried again by the next request instead of failing every request until the instance dies', async () => {
    const state = { ready: false, starts: 0 }
    const handler = serveFetch(flakyApp(state))

    await expect(handler(new Request('http://localhost/'))).rejects.toThrow('the database is not reachable yet')

    state.ready = true
    const response = await handler(new Request('http://localhost/'))

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true })
    expect(state.starts).toBe(2)
  })

  it('keeps one running app once the start-up has worked: no boot per request', async () => {
    const state = { ready: true, starts: 0 }
    const handler = serveFetch(flakyApp(state))

    await handler(new Request('http://localhost/a'))
    await handler(new Request('http://localhost/b'))
    await handler(new Request('http://localhost/c'))

    expect(state.starts).toBe(1)
  })

  it('boots once for requests that arrive while it is starting, and all of them are served', async () => {
    const state = { ready: true, starts: 0 }
    const handler = serveFetch(flakyApp(state))

    const responses = await Promise.all([
      handler(new Request('http://localhost/a')),
      handler(new Request('http://localhost/b')),
      handler(new Request('http://localhost/c'))
    ])

    expect(responses.map(response => response.status)).toEqual([200, 200, 200])
    expect(state.starts).toBe(1)
  })

  it('lets requests that were waiting on a failed start-up fail together, then the next one retry', async () => {
    const state = { ready: false, starts: 0 }
    const handler = serveFetch(flakyApp(state))

    const settled = await Promise.allSettled([
      handler(new Request('http://localhost/a')),
      handler(new Request('http://localhost/b'))
    ])
    expect(settled.map(result => result.status)).toEqual(['rejected', 'rejected'])
    expect(state.starts).toBe(1)

    state.ready = true
    expect((await handler(new Request('http://localhost/c'))).status).toBe(200)
    expect(state.starts).toBe(2)
  })

  it('applies to a Cloudflare worker, which shares the same cached boot', async () => {
    const state = { ready: false, starts: 0 }
    const worker = serveCloudflare(flakyApp(state))

    await expect(worker.fetch(new Request('http://localhost/'))).rejects.toThrow('not reachable')

    state.ready = true
    expect((await worker.fetch(new Request('http://localhost/'))).status).toBe(200)
  })
})
