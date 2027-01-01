import { StoneApp } from '@stone-js/core'
import { createTestApp, makeIncomingEvent } from '@stone-js/testing'
import { Authz } from '../../src/decorators/Authz'

/** An application that is not served over HTTP: a command, a queued job, a scheduled task. */
@Authz()
@StoneApp({ name: 'job-runner' })
class JobRunner {
  handle (): string {
    return 'handled'
  }
}

describe('an event that is not an HTTP request is not given an ability, and does not fail', () => {
  it('reaches its handler: it carries no principal to read, so there is no ability to build', async () => {
    // The ability middleware is a kernel middleware, so it sees every event. It asked the event for
    // `getUser()`, which only an HTTP event has, and threw `TypeError: event.getUser is not a
    // function`, surfaced as "The error handler for TypeError is not provided", for every command or
    // job of an application that enabled the module.
    const app = await createTestApp({ modules: [JobRunner], envFile: false })

    const response = await app.send(makeIncomingEvent())

    expect(response.content).toBe('handled')
  })
})
