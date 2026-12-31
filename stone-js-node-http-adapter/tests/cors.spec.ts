import { IBlueprint, StoneApp } from '@stone-js/core'
import { NodeHttp } from '../src/decorators/NodeHttp'
import { Cors, corsBlueprint } from '@stone-js/http-core'
import { LOOPBACK, RawResponse, RunningApp, send, serveHandler, serveModules } from './helpers/serveApp'

/* eslint-disable @typescript-eslint/no-extraneous-class */

const ORIGIN = 'https://app.example.com'

const PREFLIGHT = {
  origin: ORIGIN,
  'access-control-request-method': 'POST',
  'access-control-request-headers': 'x-requested-with'
}

/**
 * A real preflight: an OPTIONS request the way a browser sends it, to a real server.
 */
const preflight = async (app: RunningApp, path = '/tasks'): Promise<RawResponse> => {
  return await send(app.url + path, { method: 'OPTIONS', headers: PREFLIGHT })
}

/**
 * The headers that belong to CORS, which is what two configurations are compared on.
 */
const corsHeaders = (response: RawResponse): Record<string, unknown> => {
  return Object.fromEntries(
    Object.entries(response.headers).filter(([name]) => name.startsWith('access-control-') || name === 'vary')
  )
}

describe('cross-origin requests, on a real server', () => {
  const running: RunningApp[] = []

  /**
   * An imperative application with CORS installed, configured the way the test says.
   */
  const start = async (configure: (blueprint: IBlueprint) => void): Promise<RunningApp> => {
    const app = await serveHandler(() => 'hello', { blueprints: [corsBlueprint], configure })
    running.push(app)
    return app
  }

  afterEach(async () => {
    await Promise.all(running.splice(0).map(async (app) => await app.stop()))
  })

  describe('allowedHeaders', () => {
    it('is read when it is a string, with the same effect as an array', async () => {
      // Measured on a real preflight: `allowedHeaders: 'Content-Type, Authorization'` was ignored,
      // and the headers the browser asked for were echoed back instead, so the list the application
      // wrote never restricted anything.
      const asString = await start((blueprint) => blueprint.set('stone.http.cors', { origin: [ORIGIN], allowedHeaders: 'Content-Type, Authorization' }))
      const asArray = await start((blueprint) => blueprint.set('stone.http.cors', { origin: [ORIGIN], allowedHeaders: ['Content-Type', 'Authorization'] }))

      const fromString = await preflight(asString)
      const fromArray = await preflight(asArray)

      expect(fromString.headers['access-control-allow-headers']).toBe('Content-Type,Authorization')
      expect(fromArray.headers['access-control-allow-headers']).toBe('Content-Type,Authorization')
      expect(corsHeaders(fromString)).toEqual(corsHeaders(fromArray))
    })

    it('still echoes what the browser asked for when nothing is configured', async () => {
      const app = await start((blueprint) => blueprint.set('stone.http.cors', { origin: [ORIGIN], allowedHeaders: '' }))

      const response = await preflight(app)

      expect(response.headers['access-control-allow-headers']).toBe('x-requested-with')
      expect(response.headers.vary).toContain('Access-Control-Request-Headers')
    })
  })

  describe('a policy set as one object', () => {
    it('keeps the defaults of what it leaves out, which is what the documentation recommends', async () => {
      // `blueprint.set('stone.http.cors', { ... })` replaced the whole bucket, defaults included, so
      // the preflight carried `Access-Control-Max-Age: undefined`. The starter writes exactly this.
      const app = await start((blueprint) => blueprint.set('stone.http.cors', { origin: [ORIGIN], preflightStop: true }))

      const response = await preflight(app)

      expect(response.status).toBe(204)
      expect(response.headers['access-control-max-age']).toBe('86400')
      expect(response.headers['access-control-allow-origin']).toBe(ORIGIN)
      Object.values(response.headers).forEach((value) => expect(String(value)).not.toContain('undefined'))
    })

    it('answers like the same policy set key by key', async () => {
      const asObject = await start((blueprint) => blueprint.set('stone.http.cors', { origin: [ORIGIN], preflightStop: true }))
      const byKeys = await start((blueprint) => blueprint
        .set('stone.http.cors.origin', [ORIGIN])
        .set('stone.http.cors.preflightStop', true))

      expect(corsHeaders(await preflight(asObject))).toEqual(corsHeaders(await preflight(byKeys)))
    })

    it('sends no max age when the application says there is none', async () => {
      const app = await start((blueprint) => blueprint.set('stone.http.cors', { origin: [ORIGIN], maxAge: null, preflightStop: true }))

      expect((await preflight(app)).headers).not.toHaveProperty('access-control-max-age')
    })
  })

  describe('the preflight answered by preflightStop', () => {
    it('has no body, no content type and no etag, and keeps its CORS headers', async () => {
      // The answer was the handler's response with a new status: it kept the `Content-Type` and the
      // `ETag` of a body it no longer had.
      const app = await start((blueprint) => blueprint.set('stone.http.cors', { origin: [ORIGIN], preflightStop: true, allowedHeaders: ['Content-Type'] }))

      const response = await preflight(app)

      expect(response.status).toBe(204)
      expect(response.body).toHaveLength(0)
      expect(response.headers).not.toHaveProperty('content-type')
      expect(response.headers).not.toHaveProperty('etag')
      expect(response.headers['access-control-allow-origin']).toBe(ORIGIN)
      expect(response.headers['access-control-allow-headers']).toBe('Content-Type')
      expect(response.headers['access-control-max-age']).toBe('86400')
      expect(response.headers.vary).toBe('Origin')
    })

    it('answers a path no route handles, as the documentation says', async () => {
      const app = await start((blueprint) => blueprint.set('stone.http.cors', { origin: [ORIGIN], preflightStop: true }))

      const response = await preflight(app, '/nothing/here')

      expect(response.status).toBe(204)
      expect(response.headers).not.toHaveProperty('content-type')
    })

    it('is a well-formed empty response with another success status', async () => {
      // With `successStatus: 200` the handler's body was kept behind `Content-Length: 0`, which a
      // client reads as a protocol error (`Parse Error: Expected HTTP/`) rather than as a response.
      const app = await start((blueprint) => blueprint.set('stone.http.cors', { origin: [ORIGIN], preflightStop: true, successStatus: 200 }))

      const response = await preflight(app)

      expect(response.status).toBe(200)
      expect(response.body).toHaveLength(0)
      expect(response.headers['content-length']).toBe('0')
      expect(response.headers).not.toHaveProperty('content-type')
      expect(response.headers).not.toHaveProperty('etag')
    })

    it('leaves an ordinary response alone', async () => {
      const app = await start((blueprint) => blueprint.set('stone.http.cors', { origin: [ORIGIN], preflightStop: true }))

      const response = await send(app.url + '/tasks', { headers: { origin: ORIGIN } })

      expect(response.status).toBe(200)
      expect(response.body.toString()).toBe('hello')
      expect(response.headers['content-type']).toContain('text/plain')
      expect(response.headers.etag).toBeDefined()
      expect(response.headers['access-control-allow-origin']).toBe(ORIGIN)
    })
  })

  describe('@Cors next to @NodeHttp', () => {
    const OPTIONS = { origin: [ORIGIN], credentials: true, maxAge: 600, preflightStop: true, successStatus: 200 }

    /**
     * A decorator stack is applied bottom-up, so `@Cors` under `@NodeHttp` is merged first and the
     * adapter's blueprint second. Whatever the adapter's blueprint carries for `stone.http.cors`
     * lands on top of what `@Cors` declared.
     */
    const answers = async (Application: new () => unknown): Promise<RawResponse> => {
      const app = await serveModules([Application])
      running.push(app)
      return await preflight(app)
    }

    it('keeps maxAge, credentials, successStatus and preflightStop when it is declared below', async () => {
      @NodeHttp({ default: true, url: LOOPBACK })
      @Cors(OPTIONS)
      @StoneApp()
      class Below {
        handle (): string { return 'hello' }
      }

      const response = await answers(Below)

      // preflightStop answered it (the handler would have said 200 `hello`), with the options given.
      expect(response.body).toHaveLength(0)
      expect(response.headers['access-control-max-age']).toBe('600')
      expect(response.headers['access-control-allow-origin']).toBe(ORIGIN)
      expect(response.headers['access-control-allow-credentials']).toBe('true')
    })

    it('answers the same whichever side of @NodeHttp it is declared on', async () => {
      @NodeHttp({ default: true, url: LOOPBACK })
      @Cors(OPTIONS)
      @StoneApp()
      class Below {
        handle (): string { return 'hello' }
      }

      @Cors(OPTIONS)
      @NodeHttp({ default: true, url: LOOPBACK })
      @StoneApp()
      class Above {
        handle (): string { return 'hello' }
      }

      const below = await answers(Below)
      const above = await answers(Above)

      expect(above.body).toHaveLength(0)
      expect(above.headers['access-control-max-age']).toBe('600')
      expect(corsHeaders(below)).toEqual(corsHeaders(above))
    })
  })
})
