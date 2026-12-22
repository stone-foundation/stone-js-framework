// @vitest-environment node
import { RuntimeError, defineStoneApp } from '@stone-js/core'
import { defineRoute, routerBlueprint } from '@stone-js/router'
import { createTestApp, TestClient } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'
import {
  CookieError,
  HttpError,
  NotFoundError,
  ForbiddenError,
  BadRequestError,
  UnauthorizedError,
  InternalServerError,
  MethodNotAllowedError
} from '@stone-js/http-core'

/**
 * The same errors as `HttpCoreErrorStatus.spec.tsx`, in an application that does not use React.
 *
 * This is what a thrown HTTP error has always answered: http-core's own error handler tells the
 * classes apart by name. It is the answer the server-rendered application must give too, so this
 * file is both the control of that one and the guard against a change here that would move it. It
 * lives in this package only because this is where a real application, a real router and a real HTTP
 * platform are already installed: `@stone-js/http-core` cannot depend on the test kit that depends
 * on it. It does not import `@stone-js/use-react`, so the application is not a React one.
 */

/** A class named differently from its parent, which is how an application names its own errors. */
class MissingUserError extends NotFoundError {
  constructor (message: string) {
    super(message)
    this.name = 'MissingUserError'
  }
}

/** A class that stands for another status than the one its parent declares. */
class GoneError extends NotFoundError {
  readonly statusCode: number = 410

  constructor (message: string) {
    super(message)
    this.name = 'GoneError'
  }
}

const errors: Record<string, new (message: string) => Error> = {
  NotFoundError,
  ForbiddenError,
  BadRequestError,
  UnauthorizedError,
  MethodNotAllowedError,
  InternalServerError,
  CookieError,
  RuntimeError,
  GoneError,
  MissingUserError,
  HttpError: class extends HttpError { constructor (message: string) { super(message, 418) } }
}

const boot = async (): Promise<TestClient> => await createTestApp({
  modules: [
    defineStoneApp({ name: 'PlainHttpErrorStatus' }, [routerBlueprint, nodeHttpAdapterBlueprint]),
    defineRoute((event: any) => { throw new errors[event.getParam('kind') as string]('the message') }, { path: '/handler/:kind' })
  ]
})

const get = async (app: TestClient, kind: string, accept = 'text/html'): Promise<any> =>
  await app.send(makeIncomingHttpEvent({ method: 'GET', url: `/handler/${kind}`, headers: { accept } }))

describe('an HTTP error thrown from a route handler, in an application without React', () => {
  // The framework logs every error it answers. Silenced here only to keep the run readable.
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => undefined) })
  afterEach(() => { vi.restoreAllMocks() })

  it.each([
    ['BadRequestError', 400, 'Bad Request'],
    ['UnauthorizedError', 401, 'Unauthorized'],
    ['ForbiddenError', 403, 'Forbidden'],
    ['NotFoundError', 404, 'Not Found'],
    ['MethodNotAllowedError', 405, 'Method Not Allowed'],
    ['InternalServerError', 500, 'Internal Server Error'],
    ['CookieError', 500, 'Internal Server Error'],
    ['RuntimeError', 500, 'Internal Server Error'],
    ['HttpError', 418, "I'm a Teapot"]
  ])('%s answers %i with "%s", never the message it was thrown with', async (kind, status, text) => {
    const html = await get(await boot(), kind)
    const json = await get(await boot(), kind, 'application/json')

    expect(html.statusCode).toBe(status)
    expect(html.content).toBe(text)
    expect(json.statusCode).toBe(status)
    expect(JSON.parse(json.content)).toEqual({ error: text })
  })

  it('answers 404 for an application error that extends NotFoundError under a name of its own', async () => {
    const response = await get(await boot(), 'MissingUserError')

    expect(response.statusCode).toBe(404)
  })

  it('lets a subclass of NotFoundError stand for another status', async () => {
    const response = await get(await boot(), 'GoneError')

    expect(response.statusCode).toBe(410)
  })
})
