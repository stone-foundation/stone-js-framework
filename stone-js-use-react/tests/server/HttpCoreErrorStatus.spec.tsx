// @vitest-environment node
import { JSX } from 'react'
import { RuntimeError } from '@stone-js/core'
import { defineRoute, routerBlueprint } from '@stone-js/router'
import { createTestApp, TestClient } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'
import { defineStoneReactApp } from '../../src/blueprint/BlueprintUtils'
import { defineErrorPage, definePage, ErrorPageRenderContext } from '@stone-js/use-react-core'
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
// Sets the server rendering middleware on the shared blueprint, which is what `@stone-js/use-react` does on import.
import '../../src/server/options/ServerUseReactBlueprint'

/**
 * `throw new NotFoundError(...)` is the everyday way to say "no such thing". It must answer 404.
 *
 * Under `@UseReact` it answered 500, with a custom error page or without one: the React error
 * handler reads the status off the error, and the HTTP error classes of `@stone-js/http-core` carried
 * none (they were told apart by name, in a handler that a server-rendered application replaces).
 *
 * Everything is real here: the kernel, the router, the error handler the React layer registers, the
 * renderer. The only thing a test replaces is the network, because `createTestApp` swaps the
 * adapter's integration for an in-memory one. `PlainHttpErrorStatus.spec.ts` is the same table for an
 * application without React, which is the answer these must match.
 */

/** A class that stands for another status than the one its parent declares. */
class GoneError extends NotFoundError {
  readonly statusCode: number = 410

  constructor (message: string) {
    super(message)
    this.name = 'GoneError'
  }
}

/** A class named differently from its parent, which is how an application names its own errors. */
class MissingUserError extends NotFoundError {
  constructor (message: string) {
    super(message)
    this.name = 'MissingUserError'
  }
}

/** A class with no HTTP meaning of its own, the kind a library throws. */
class TeapotError extends RuntimeError {
  readonly statusCode: number = 418

  constructor (message: string) {
    super(message)
    this.name = 'TeapotError'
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
  TeapotError,
  HttpError: class extends HttpError { constructor (message: string) { super(message, 418) } }
}

const raise = (event: any): never => { throw new errors[event.getParam('kind') as string]('the message') }

/** The same failure from the two places application code runs: a page, and a plain route handler. */
const Throwing = (): any => ({ handle: raise, render: (): JSX.Element => <p>fine</p> })

/** An error page prints what it was given, so a test reads the status and the error it was shown. */
const pageFor = (label: string): (() => any) => () => ({
  render: ({ error, statusCode }: ErrorPageRenderContext<Error>): JSX.Element => (
    <section>{`${label} shows ${String(statusCode)} for ${error.name}: ${error.message}`}</section>
  )
})

const boot = async (...errorPages: any[]): Promise<TestClient> => await createTestApp({
  modules: [
    defineStoneReactApp({ name: 'HttpCoreErrorStatus' }, [routerBlueprint, nodeHttpAdapterBlueprint]),
    definePage(Throwing, { path: '/page/:kind' }),
    defineRoute(raise, { path: '/handler/:kind' }),
    ...errorPages
  ]
})

const get = async (app: TestClient, url: string): Promise<any> =>
  await app.send(makeIncomingHttpEvent({ method: 'GET', url }))

/** What the application answers for each class, with a page or a handler throwing it. */
const answers: Array<[string, number]> = [
  ['BadRequestError', 400],
  ['UnauthorizedError', 401],
  ['ForbiddenError', 403],
  ['NotFoundError', 404],
  ['MethodNotAllowedError', 405]
]

describe.each([['a page', 'page'], ['a route handler', 'handler']])('an HTTP error thrown from %s', (_where, prefix) => {
  // The framework logs every error it answers. Silenced here only to keep the run readable.
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => undefined) })
  afterEach(() => { vi.restoreAllMocks() })

  describe('with the default error page', () => {
    it.each(answers)('%s answers %i', async (kind, status) => {
      const response = await get(await boot(), `/${prefix}/${kind}`)

      expect(response.statusCode).toBe(status)
      expect(response.html()).toContain('Sorry, something went wrong.')
    })
  })

  describe('with a custom error page for it', () => {
    it.each(answers)('%s answers %i and the page is told so', async (kind, status) => {
      const response = await get(await boot(defineErrorPage(pageFor('Custom page'), { error: kind })), `/${prefix}/${kind}`)

      expect(response.statusCode).toBe(status)
      expect(response.html()).toContain(`Custom page shows ${status} for ${kind}: the message`)
    })
  })

  describe('the errors that must keep answering what they always did', () => {
    it.each([
      ['RuntimeError', 500],
      ['InternalServerError', 500],
      ['CookieError', 500]
    ])('%s is still a 500, custom page or not', async (kind, status) => {
      const without = await get(await boot(), `/${prefix}/${kind}`)
      const withPage = await get(await boot(defineErrorPage(pageFor('Custom page'), { error: kind })), `/${prefix}/${kind}`)

      expect(without.statusCode).toBe(status)
      expect(withPage.statusCode).toBe(status)
      expect(withPage.html()).toContain(`Custom page shows ${status} for ${kind}: the message`)
    })

    it('keeps the status a plain HttpError was built with', async () => {
      const app = await boot(defineErrorPage(pageFor('Teapot page'), { error: 'HttpError' }))

      const response = await get(app, `/${prefix}/HttpError`)

      expect(response.statusCode).toBe(418)
      expect(response.html()).toContain('Teapot page shows 418 for HttpError')
    })

    it('keeps the status an error declares on itself', async () => {
      const response = await get(await boot(defineErrorPage(pageFor('Teapot page'), { error: 'TeapotError' })), `/${prefix}/TeapotError`)

      expect(response.statusCode).toBe(418)
      expect(response.html()).toContain('Teapot page shows 418 for TeapotError')
    })

    it('lets a subclass of NotFoundError stand for another status', async () => {
      const response = await get(await boot(defineErrorPage(pageFor('Gone page'), { error: 'GoneError' })), `/${prefix}/GoneError`)

      expect(response.statusCode).toBe(410)
      expect(response.html()).toContain('Gone page shows 410 for GoneError')
    })

    it('answers 404 for an application error that extends NotFoundError under a name of its own', async () => {
      const response = await get(await boot(), `/${prefix}/MissingUserError`)

      expect(response.statusCode).toBe(404)
    })
  })
})

describe('a page that sets its own status', () => {
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => undefined) })
  afterEach(() => { vi.restoreAllMocks() })

  it('still wins over the status of the HTTP error it renders', async () => {
    const app = await boot(defineErrorPage(() => ({
      handle: () => ({ statusCode: 410 }),
      render: ({ statusCode }: ErrorPageRenderContext): JSX.Element => <p>{`Gone shows ${String(statusCode)}`}</p>
    }), { error: 'NotFoundError' }))

    const response = await get(app, '/page/NotFoundError')

    expect(response.statusCode).toBe(410)
    expect(response.html()).toContain('Gone shows 410')
  })
})
