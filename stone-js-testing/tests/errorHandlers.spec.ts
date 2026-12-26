import { defineHookListener } from '@stone-js/core'
import { NotFoundError, httpCoreBlueprint } from '@stone-js/http-core'
import { createTestApp } from '../src/createTestApp'
import { makeIncomingEvent } from '../src/factories'
import { makeIncomingHttpEvent } from '../src/http'

/**
 * An app may stack several contexts over one domain: an HTTP service and a console, say. The kernel's
 * default error handler is one for the whole app, and the HTTP blueprint registers the HTTP one. So an
 * event of another context that fails meets a handler written for HTTP events.
 */
describe('an app that carries the HTTP blueprint', () => {
  const failing = (error: Error): any => ({ stone: { kernel: { eventHandler: () => { throw error } } } })

  /** What reaches the error handling of the adapter: the hook runs before its handler is resolved. */
  const reachedTheAdapter = (): { errors: Error[], hook: any } => {
    const errors: Error[] = []
    return { errors, hook: defineHookListener(({ error }: { error: Error }) => { errors.push(error) }, { name: 'onHandlingAdapterError' }) }
  }

  it('answers an HTTP event that fails with the HTTP answer for that error', async () => {
    const app = await createTestApp({ modules: [httpCoreBlueprint as any, failing(new NotFoundError('No such page'))] })

    const response = await app.send(makeIncomingHttpEvent({ url: '/missing' }))

    expect(response.statusCode).toBe(404)
  })

  it('hands an event that is not an HTTP one to its own adapter with the error it raised', async () => {
    const { errors, hook } = reachedTheAdapter()
    const app = await createTestApp({ modules: [httpCoreBlueprint as any, failing(new Error('The import failed')), hook] })

    // A console command, a queued job: an event with no `accept` header to negotiate. The test adapter
    // has no error handler of its own, so the send rejects; what matters is which error it was asked about.
    await app.send(makeIncomingEvent({ _task: 'import' })).catch(() => undefined)

    expect(errors.map((error) => error.message)).toEqual(['The import failed'])
  })

  it('does the same for an error that the HTTP handler knows by name', async () => {
    const { errors, hook } = reachedTheAdapter()
    const app = await createTestApp({ modules: [httpCoreBlueprint as any, failing(new NotFoundError('The report does not exist')), hook] })

    await app.send(makeIncomingEvent({ _task: 'report' })).catch(() => undefined)

    expect(errors.map((error) => error.message)).toEqual(['The report does not exist'])
  })
})
