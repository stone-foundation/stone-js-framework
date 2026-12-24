// @vitest-environment node
import { createTestApp, TestClient, TestResponse } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { Logger } from '@stone-js/core'
import { OutgoingHttpResponse } from '@stone-js/http-core'

/**
 * A full-stack application: pages from `@UseReact()` and an API from controllers, in one kernel.
 *
 * The fixture is the shape of the isomorphic-validation starter (a controller with a `validation`
 * route option, `@Validation()`, an `@ErrorHandler` mapping `ValidationError` to a 422) plus
 * `@UseReact()` and two pages. It is booted for real with `createTestApp()` and asked real
 * questions: nothing here is mocked, so what passes is what the kernel does in production.
 *
 * The rule under test: an error page is for people who asked for a page. A client that asked for
 * JSON keeps the JSON its controller or error handler produced, and gets a JSON error when nothing
 * produced one.
 */

const BROWSER = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8'
const JSON_TYPE = 'application/json'

interface Ask {
  accept?: string
  contentType?: string
  headers?: Record<string, string>
  body?: unknown
}

describe('a mixed application (@UseReact() and controllers)', () => {
  let app: TestClient

  beforeAll(async () => {
    app = await createTestApp({ appDir: 'tests/fixtures/mixed-app' })
  })

  const ask = async (method: string, url: string, { accept, contentType, headers = {}, body }: Ask = {}): Promise<TestResponse<OutgoingHttpResponse>> => {
    return await app.send<OutgoingHttpResponse>(makeIncomingHttpEvent({
      url,
      body,
      method,
      headers: {
        ...(accept !== undefined ? { accept } : {}),
        ...(contentType !== undefined ? { 'content-type': contentType } : {}),
        ...headers
      }
    } as any))
  }

  const contentType = (response: TestResponse<OutgoingHttpResponse>): string => String(response.getHeader('content-type'))

  describe('a client that asks for JSON', () => {
    it('keeps the 422 its validation error handler produced', async () => {
      const response = await ask('POST', '/tasks', { accept: JSON_TYPE, contentType: JSON_TYPE, body: { title: 5 } })

      expect(response.statusCode).toBe(422)
      expect(contentType(response)).toContain('application/json')
      expect(response.json()).toEqual({
        message: 'The given data failed validation.',
        errors: { 'body.title': [expect.any(String)] }
      })
    })

    it('still gets the 201 of a valid request', async () => {
      const response = await ask('POST', '/tasks', { accept: JSON_TYPE, contentType: JSON_TYPE, body: { title: 'Write docs' } })

      expect(response.statusCode).toBe(201)
      expect(contentType(response)).toContain('application/json')
      expect(response.json()).toEqual({ id: 1, title: 'Write docs' })
    })

    it('keeps the 404 a controller built itself', async () => {
      const response = await ask('GET', '/probe/gone', { accept: JSON_TYPE })

      expect(response.statusCode).toBe(404)
      expect(contentType(response)).toContain('application/json')
      expect(response.json()).toEqual({ error: 'This task is gone.', code: 'task_gone' })
    })

    it('keeps the 500 a controller chose to report', async () => {
      const response = await ask('GET', '/probe/queue', { accept: JSON_TYPE })

      expect(response.statusCode).toBe(500)
      expect(contentType(response)).toContain('application/json')
      expect(response.json()).toEqual({ error: 'The queue is down.', code: 'queue_down' })
    })

    it('keeps the JSON 404 of a route that does not exist', async () => {
      const response = await ask('GET', '/nothing-here', { accept: JSON_TYPE })

      expect(response.statusCode).toBe(404)
      expect(contentType(response)).toContain('application/json')
      expect(response.json()).toEqual({ error: 'Not Found' })
    })

    it('answers an error nothing handled with a JSON 500 that says nothing about the cause', async () => {
      const response = await ask('GET', '/probe/boom', { accept: JSON_TYPE })

      expect(response.statusCode).toBe(500)
      expect(contentType(response)).toContain('application/json')
      expect(response.json()).toEqual({ error: 'Internal Server Error' })
      expect(response.text()).not.toContain('secret internal detail')
    })

    it('answers an error nothing handled with the status the error declared', async () => {
      const response = await ask('GET', '/probe/teapot', { accept: JSON_TYPE })

      expect(response.statusCode).toBe(418)
      expect(contentType(response)).toContain('application/json')
      expect(response.json()).toEqual({ error: "I'm a Teapot" })
    })

    it('gives a client error the message its error meant for the client', async () => {
      const response = await ask('GET', '/probe/conflict', { accept: JSON_TYPE })

      expect(response.statusCode).toBe(409)
      expect(contentType(response)).toContain('application/json')
      expect(response.json()).toEqual({ error: 'That title is already taken.' })
    })

    it('keeps the message of a server error to itself, whatever status it declared', async () => {
      const response = await ask('GET', '/probe/unavailable', { accept: JSON_TYPE })

      expect(response.statusCode).toBe(503)
      expect(contentType(response)).toContain('application/json')
      expect(response.json()).toEqual({ error: 'Internal Server Error' })
      expect(response.text()).not.toContain('db-primary')
    })

    it('answers a failing page route with JSON too: nothing about the route makes a page the better answer', async () => {
      const response = await ask('GET', '/page-broken', { accept: JSON_TYPE })

      expect(response.statusCode).toBe(500)
      expect(contentType(response)).toContain('application/json')
      expect(response.json()).toEqual({ error: 'Internal Server Error' })
    })

    it('still renders a page route that works, because a page has no other representation', async () => {
      const response = await ask('GET', '/', { accept: JSON_TYPE })

      expect(response.statusCode).toBe(200)
      expect(contentType(response)).toContain('text/html')
      expect(response.html()).toContain('<h1>Home</h1>')
    })

    it('is recognised by a quality value: JSON preferred over HTML wins', async () => {
      const response = await ask('GET', '/probe/boom', { accept: 'text/html;q=0.5, application/json' })

      expect(contentType(response)).toContain('application/json')
    })

    it('is recognised by the usual client default: JSON first, anything else as a fallback', async () => {
      const response = await ask('GET', '/probe/boom', { accept: 'application/json, text/plain, */*' })

      expect(contentType(response)).toContain('application/json')
    })
  })

  describe('a client that sends JSON and states no preference for the answer', () => {
    it('keeps the JSON 422 (the request body says what the client speaks)', async () => {
      const response = await ask('POST', '/tasks', { contentType: JSON_TYPE, body: { title: 5 } })

      expect(response.statusCode).toBe(422)
      expect(contentType(response)).toContain('application/json')
    })

    it('keeps the JSON 422 when the only thing it accepts is anything (`*/*`)', async () => {
      const response = await ask('POST', '/tasks', { accept: '*/*', contentType: JSON_TYPE, body: { title: 5 } })

      expect(response.statusCode).toBe(422)
      expect(contentType(response)).toContain('application/json')
    })

    it('gets a JSON error for an unhandled one', async () => {
      const response = await ask('POST', '/probe/boom-on-post', { contentType: JSON_TYPE, body: {} })

      expect(contentType(response)).toContain('application/json')
    })
  })

  describe('an XMLHttpRequest that states no preference for the answer', () => {
    it('gets JSON', async () => {
      const response = await ask('GET', '/probe/boom', { headers: { 'x-requested-with': 'XMLHttpRequest' } })

      expect(response.statusCode).toBe(500)
      expect(contentType(response)).toContain('application/json')
    })
  })

  describe('a browser', () => {
    it('gets the HTML error page for the 422, with the status its handler chose', async () => {
      const response = await ask('POST', '/tasks', { accept: BROWSER, contentType: 'application/x-www-form-urlencoded', body: { title: 5 } })

      expect(response.statusCode).toBe(422)
      expect(contentType(response)).toContain('text/html')
      expect(response.html()).toContain('<html')
    })

    it('gets the HTML error page for a route that does not exist', async () => {
      const response = await ask('GET', '/nothing-here', { accept: BROWSER })

      expect(response.statusCode).toBe(404)
      expect(contentType(response)).toContain('text/html')
      expect(response.html()).toContain('<html')
    })

    it('gets the HTML error page for an error nothing handled', async () => {
      const response = await ask('GET', '/probe/boom', { accept: BROWSER })

      expect(response.statusCode).toBe(500)
      expect(contentType(response)).toContain('text/html')
      expect(response.html()).toContain('<html')
    })

    it('gets the HTML error page when a page route fails', async () => {
      const response = await ask('GET', '/page-broken', { accept: BROWSER })

      expect(response.statusCode).toBe(500)
      expect(contentType(response)).toContain('text/html')
      expect(response.html()).toContain('<html')
    })

    it('gets the page', async () => {
      const response = await ask('GET', '/', { accept: BROWSER })

      expect(response.statusCode).toBe(200)
      expect(contentType(response)).toContain('text/html')
      expect(response.html()).toContain('<h1>Home</h1>')
    })

    it('gets HTML even from a page that sends a JSON body, because it said it wants HTML', async () => {
      const response = await ask('POST', '/tasks', { accept: 'text/html', contentType: JSON_TYPE, body: { title: 5 } })

      expect(response.statusCode).toBe(422)
      expect(contentType(response)).toContain('text/html')
    })
  })

  describe('a client that states nothing at all', () => {
    it('gets the HTML error page, as it always did', async () => {
      const response = await ask('GET', '/nothing-here')

      expect(response.statusCode).toBe(404)
      expect(contentType(response)).toContain('text/html')
    })

    it('gets the HTML error page when it accepts anything', async () => {
      const response = await ask('GET', '/probe/boom', { accept: '*/*' })

      expect(response.statusCode).toBe(500)
      expect(contentType(response)).toContain('text/html')
    })
  })

  describe('an HTTP error thrown by a controller', () => {
    // Waits for #345 and #347 (the router and http-core errors declare their status). On this base a
    // `NotFoundError` carries none, so the default error handling of a `@UseReact()` application
    // answers 500 for a browser and for an API client alike, and this cannot pass. Remove `.skip` once
    // both are merged: the expectations below are what they make true.
    it.skip('answers a NotFoundError with a 404, as JSON for a client that asked for it and as a page for a browser', async () => {
      const asJson = await ask('GET', '/probe/missing', { accept: JSON_TYPE })
      const asPage = await ask('GET', '/probe/missing', { accept: BROWSER })

      expect(asJson.statusCode).toBe(404)
      expect(contentType(asJson)).toContain('application/json')
      expect(asJson.json()).toEqual({ error: 'There is no task 42.' })
      expect(asPage.statusCode).toBe(404)
      expect(contentType(asPage)).toContain('text/html')
    })
  })

  describe('what the answer depends on', () => {
    const vary = (response: TestResponse<OutgoingHttpResponse>): string[] => {
      return String(response.getHeader('vary') ?? '').split(/\s*,\s*/).filter((field) => field !== '')
    }

    it('tells caches an error kept for a JSON client depends on Accept', async () => {
      const response = await ask('POST', '/tasks', { accept: JSON_TYPE, contentType: JSON_TYPE, body: { title: 5 } })

      expect(response.statusCode).toBe(422)
      expect(vary(response)).toContain('Accept')
    })

    it('tells caches a JSON error built for a client depends on Accept', async () => {
      const response = await ask('GET', '/probe/boom', { accept: JSON_TYPE })

      expect(contentType(response)).toContain('application/json')
      expect(vary(response)).toContain('Accept')
    })

    it('tells caches the error page of a browser depends on Accept', async () => {
      const response = await ask('GET', '/probe/boom', { accept: BROWSER })

      expect(contentType(response)).toContain('text/html')
      expect(vary(response)).toContain('Accept')
    })

    it('tells caches the 404 of an unknown route depends on Accept, for both clients', async () => {
      const asJson = await ask('GET', '/nothing-here', { accept: JSON_TYPE })
      const asPage = await ask('GET', '/nothing-here', { accept: BROWSER })

      expect(vary(asJson)).toContain('Accept')
      expect(vary(asPage)).toContain('Accept')
    })

    it('tells caches the error page of a failing page route depends on Accept', async () => {
      const response = await ask('GET', '/page-broken', { accept: BROWSER })

      expect(response.statusCode).toBe(500)
      expect(vary(response)).toContain('Accept')
    })

    it('adds to the Vary a response already carries, and does not replace it', async () => {
      const response = await ask('GET', '/probe/varied', { accept: JSON_TYPE })

      expect(response.statusCode).toBe(500)
      expect(vary(response)).toEqual(['Origin', 'Accept'])
    })

    it('says it once when the response already varies on Accept', async () => {
      const response = await ask('GET', '/probe/varied-on-accept', { accept: JSON_TYPE })

      expect(vary(response).map((field) => field.toLowerCase())).toEqual(['accept'])
    })

    it('leaves a page that renders alone: nothing about it depends on Accept', async () => {
      const response = await ask('GET', '/', { accept: BROWSER })

      expect(response.statusCode).toBe(200)
      expect(vary(response)).not.toContain('Accept')
    })

    it('leaves a successful JSON answer alone too', async () => {
      const response = await ask('POST', '/tasks', { accept: JSON_TYPE, contentType: JSON_TYPE, body: { title: 'Write docs' } })

      expect(response.statusCode).toBe(201)
      expect(vary(response)).not.toContain('Accept')
    })
  })

  describe('what is logged', () => {
    afterEach(() => { vi.restoreAllMocks() })

    it('still reports an error nothing handled, since no error page renderer will', async () => {
      const spy = vi.spyOn(Logger.getInstance(), 'error').mockImplementation(() => {})

      const response = await ask('GET', '/probe/boom', { accept: JSON_TYPE })

      expect(response.statusCode).toBe(500)
      expect(spy).toHaveBeenCalledTimes(1)
      expect(spy.mock.calls[0][0]).toBe('Answering /probe/boom with a JSON error: secret internal detail')
      expect(spy.mock.calls[0][1]).toEqual({ error: expect.objectContaining({ message: 'secret internal detail', stack: expect.stringContaining('Error') }) })
    })

    it('does not fail the response because the logger failed', async () => {
      vi.spyOn(Logger.getInstance(), 'error').mockImplementation(() => { throw new Error('the log sink is down') })

      const response = await ask('GET', '/probe/boom', { accept: JSON_TYPE })

      expect(response.statusCode).toBe(500)
      expect(response.json()).toEqual({ error: 'Internal Server Error' })
    })
  })
})
