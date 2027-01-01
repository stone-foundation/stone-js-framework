import { defineStoneApp, ILogger } from '@stone-js/core'
import { defineRoutes } from '../../src/blueprint/KernelUtils'
import { routerBlueprint } from '../../src/options/RouterBlueprint'
// The real application, booted in memory and reached by path: this package declares no dependency on
// `testing` or `http-core`, and declaring one is a lockfile change.
import { createTestApp } from '../../../stone-js-testing/src/createTestApp'
import { makeIncomingHttpEvent } from '../../../stone-js-testing/src/http'
import { httpCoreBlueprint } from '../../../stone-js-http-core/src/options/HttpConfig'

/**
 * What the router writes in the log when a request does not find its route, on a real application.
 *
 * A request for a path that is not there, or with a method the path does not take, is the client's
 * doing. Written as an error with its stack, a scanner probing for `/wp-admin` filled the error log
 * with one stack per probe. It is one line at the `info` level now, and a failure of the application
 * itself is still an error.
 */
describe('what the router logs for a request that finds no route', () => {
  const lines: Array<{ level: string, message: string, withError: boolean }> = []
  const logger = Object.fromEntries(['error', 'warn', 'info', 'debug', 'trace'].map((level) => [
    level,
    (message: string, context?: unknown) => { lines.push({ level, message, withError: context !== undefined }) }
  ])) as unknown as ILogger

  const start = async (): Promise<Awaited<ReturnType<typeof createTestApp>>> => {
    const application = defineStoneApp({ name: 'Probed' }, [
      httpCoreBlueprint,
      routerBlueprint,
      defineRoutes([
        { path: '/tasks', method: 'GET', handler: () => ({ tasks: [] }) },
        { path: '/boom', method: 'GET', handler: () => { throw new Error('the database is down') } }
      ])
    ])

    return await createTestApp({
      modules: [application] as never,
      envFile: false,
      blueprint: { stone: { logger: { resolver: () => logger } } } as never
    })
  }

  beforeEach(() => { lines.length = 0 })

  it('is one info line, with the message and no stack, for a route that is not there', async () => {
    const app = await start()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/wp-admin' }))

    expect(response.statusCode).toBe(404)
    expect(lines.filter(({ level }) => level === 'error')).toEqual([])
    expect(lines.filter(({ level }) => level === 'info')).toHaveLength(1)
    expect(lines.find(({ level }) => level === 'info')?.withError).toBe(false)
  })

  it('is one info line for a path that does not take the method', async () => {
    const app = await start()

    const response = await app.send(makeIncomingHttpEvent({ method: 'DELETE', url: '/tasks' }))

    expect(response.statusCode).toBe(405)
    expect(lines.filter(({ level }) => level === 'error')).toEqual([])
    expect(lines.filter(({ level }) => level === 'info')).toHaveLength(1)
  })

  it('is still an error, with its stack, when the application itself fails', async () => {
    const app = await start()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/boom' }))

    expect(response.statusCode).toBe(500)
    expect(lines.filter(({ level }) => level === 'error')).toEqual([{ level: 'error', message: 'the database is down', withError: true }])
    // And what it says to the client is the text of its status, not the message of the failure.
    expect(JSON.stringify(response.content)).not.toContain('database')
  })
})
