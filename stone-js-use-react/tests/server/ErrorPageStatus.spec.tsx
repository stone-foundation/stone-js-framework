// @vitest-environment node
import { JSX } from 'react'
import { RuntimeError } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { createTestApp, TestClient } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'
import { defineStoneReactApp } from '../../src/blueprint/BlueprintUtils'
import { defineErrorPage, definePage, ErrorPageRenderContext } from '@stone-js/use-react-core'
// Sets the server rendering middleware on the shared blueprint, which is what `@stone-js/use-react` does on import.
import '../../src/server/options/ServerUseReactBlueprint'

/**
 * A custom error page changes the body of an error answer, never its status.
 *
 * Everything is real here: the kernel, the router that finds no route, the error handler the React
 * layer registers for the page, the renderer. The only thing a test replaces is the network, because
 * `createTestApp` swaps the adapter's integration for an in-memory one.
 */

/** A page that fails in the three ways a page can. */
const Throwing = (): any => ({
  handle: (event: any) => {
    const kind = event.getParam('kind')
    if (kind === 'runtime') throw new RuntimeError('a plain failure')
    if (kind === 'declared') throw Object.assign(new RuntimeError('a teapot'), { name: 'TeapotError', statusCode: 418 })
    return { ok: true }
  },
  render: (): JSX.Element => <p>fine</p>
})

/** Each error page prints what it was given, so a test reads the status it was shown. */
const pageFor = (label: string): (() => any) => () => ({
  render: ({ error, statusCode }: ErrorPageRenderContext<Error>): JSX.Element => (
    <section>{`${label} shows ${String(statusCode)} for ${error.name}: ${error.message}`}</section>
  )
})

const boot = async (...errorPages: any[]): Promise<TestClient> => await createTestApp({
  modules: [
    defineStoneReactApp({ name: 'ErrorPageStatus' }, [routerBlueprint, nodeHttpAdapterBlueprint]),
    definePage(() => ({ render: (): JSX.Element => <p>home</p> }), { path: '/' }),
    definePage(Throwing, { path: '/throw/:kind' }),
    ...errorPages
  ]
})

const get = async (app: TestClient, url: string): Promise<any> =>
  await app.send(makeIncomingHttpEvent({ method: 'GET', url }))

describe('a custom error page keeps the status the error stands for', () => {
  // The framework logs every error it answers. Silenced here only to keep the run readable.
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => undefined) })
  afterEach(() => { vi.restoreAllMocks() })

  it('answers 404 with the custom page when no route matches', async () => {
    const app = await boot(defineErrorPage(pageFor('Not found page'), { error: 'RouteNotFoundError' }))

    const response = await get(app, '/nowhere')

    expect(response.statusCode).toBe(404)
    expect(response.html()).toContain('Not found page shows 404 for RouteNotFoundError')
    expect(response.html()).toContain('Route /nowhere could not be found.')
  })

  it('answers 404 exactly as it does without a custom page', async () => {
    const without = await get(await boot(), '/nowhere')
    const withPage = await get(await boot(defineErrorPage(pageFor('Not found page'), { error: 'RouteNotFoundError' })), '/nowhere')

    expect(without.statusCode).toBe(404)
    expect(withPage.statusCode).toBe(without.statusCode)
  })

  it('answers 405 with the custom page when the path exists under another method', async () => {
    const app = await boot(defineErrorPage(pageFor('Method page'), { error: 'MethodNotAllowedError' }))

    const response = await app.send(makeIncomingHttpEvent({ method: 'POST', url: '/' }))

    expect(response.statusCode).toBe(405)
    expect(response.html()).toContain('Method page shows 405 for MethodNotAllowedError')
  })

  it('still answers 500 for a plain runtime error, custom page or not', async () => {
    const app = await boot(defineErrorPage(pageFor('Runtime page'), { error: 'RuntimeError' }))

    const response = await get(app, '/throw/runtime')

    expect(response.statusCode).toBe(500)
    expect(response.html()).toContain('Runtime page shows 500 for RuntimeError: a plain failure')
  })

  it('still answers the status an error declares on itself', async () => {
    const app = await boot(defineErrorPage(pageFor('Teapot page'), { error: 'TeapotError' }))

    const response = await get(app, '/throw/declared')

    expect(response.statusCode).toBe(418)
    expect(response.html()).toContain('Teapot page shows 418 for TeapotError')
  })

  it('does not take the route-not-found status away from a page that sets its own', async () => {
    const app = await boot(defineErrorPage(() => ({
      handle: () => ({ statusCode: 410 }),
      render: ({ statusCode }: ErrorPageRenderContext): JSX.Element => <p>{`Gone shows ${String(statusCode)}`}</p>
    }), { error: 'RouteNotFoundError' }))

    const response = await get(app, '/nowhere')

    expect(response.statusCode).toBe(410)
    expect(response.html()).toContain('Gone shows 410')
  })
})
