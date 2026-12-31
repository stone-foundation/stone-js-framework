import { z } from 'zod'
import { readSource } from '../src/sources'
import { validate } from '../src/middleware/validate'
import { validateEvent } from '../src/validateEvent'
import { ValidationError } from '../src/errors/ValidationError'
// The real HTTP event, reached by path: this package declares no dependency on `http-core`, and what
// `readSource` reads off an event is only worth asserting on the event an adapter really builds,
// whose `params` is the route's and is undefined until a route is resolved.
import { HttpMethods } from '../../stone-js-http-core/src/declarations'
import { IncomingHttpEvent } from '../../stone-js-http-core/src/IncomingHttpEvent'

const IdParams = z.object({ id: z.string().min(1) })

/** An event no route was resolved for yet, as a kernel middleware sees it. */
const unrouted = (body: Record<string, unknown>): IncomingHttpEvent => IncomingHttpEvent.create({
  ip: '127.0.0.1',
  body,
  method: HttpMethods.POST,
  url: new URL('http://localhost/users/7'),
  source: { rawEvent: {}, rawContext: {}, platform: 'test' } as any
})

describe('the route parameters of a request no route was resolved for', () => {
  it('are none, not a field of the body that happens to be named params', () => {
    // Replayed on the real event: `event.params` is the route's, so it is undefined before routing,
    // and the reader then asked `event.get('params')`, which looks for a field NAMED params in the
    // body. The caller's own body was read as the route's parameters.
    expect(readSource(unrouted({ params: { id: '7' } }), 'params')).toEqual({})
    expect(readSource(unrouted({}), 'params')).toEqual({})
  })

  it('are none either for a rule validated before routing, which refuses what is not there', () => {
    const issues = (): unknown => {
      try { validateEvent(unrouted({ params: { id: '7' } }), { params: IdParams }) } catch (error) { return (error as ValidationError).issues.map((issue) => issue.path.join('.')) }
    }

    expect(issues()).toEqual(['params.id'])
  })

  it('are refused by validate() as a kernel middleware, whatever the body claims', async () => {
    const event = unrouted({ params: { id: '7' } })
    const next = async (): Promise<string> => 'reached'

    await expect(validate({ params: IdParams })(event as any, next as any)).rejects.toBeInstanceOf(ValidationError)
  })
})
