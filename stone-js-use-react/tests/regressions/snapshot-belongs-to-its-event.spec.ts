// @vitest-environment node
import { createTestApp, TestClient } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

/**
 * `@Snapshot` writes into the snapshot of the event its service was built for.
 *
 * The decorator read "the" runtime from `ReactRuntime.instance`, a static set by whichever event booted
 * last. Two server-side renders running at the same moment shared it: the data one event loaded was
 * written into the snapshot of the other, and so rendered into the other user's page. A service now asks
 * the container that built it. The application is booted for real with `createTestApp()` and asked two
 * questions at once, the slow one first.
 */
describe('@Snapshot, with two requests at the same time', () => {
  let app: TestClient

  beforeAll(async () => {
    app = await createTestApp({ appDir: 'tests/fixtures/snapshot-app' })
  })

  const ask = async (user: string): Promise<any> => {
    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: `/profile/${user}` } as any))
    expect(response.statusCode).toBe(200)
    return response.json()
  }

  /** What an event's snapshot holds: the entries of this one event, each under the name of its method. */
  const entries = (body: any): unknown[] => Object.values(body.snapshot).map((event: any) => event.Profiles.show)

  it('keeps what each request loaded in the snapshot of that request, and nothing of the other', async () => {
    const [slow, fast] = await Promise.all([ask('slow'), ask('fast')])

    expect(slow.profile).toEqual({ user: 'slow' })
    expect(fast.profile).toEqual({ user: 'fast' })

    expect(entries(slow)).toEqual([{ user: 'slow' }])
    expect(entries(fast)).toEqual([{ user: 'fast' }])
  })

  it('serves a request that comes alone just as well', async () => {
    const body = await ask('alone')

    expect(entries(body)).toEqual([{ user: 'alone' }])
  })
})
