import { tencentScfHttpAdapterBlueprint } from '../../src/options/TencentScfHttpAdapterBlueprint'
import { MetaBodyEventMiddleware } from '../../src/middleware/BodyEventMiddleware'
import { MetaIncomingEventMiddleware } from '../../src/middleware/IncomingEventMiddleware'
import { MetaServerResponseMiddleware } from '../../src/middleware/ServerResponseMiddleware'

describe('tencentScfHttpAdapterBlueprint defaults', () => {
  it('parses the request body without any middleware configuration', () => {
    // The trap: the body middleware was exported but not listed, so a POST reached the handler with
    // an empty body and no error anywhere, while the same app received it on Node and on Lambda.
    const [adapter] = (tencentScfHttpAdapterBlueprint.stone as any).adapters

    expect(adapter.middleware).toContain(MetaBodyEventMiddleware)
    expect(adapter.middleware).toEqual([
      MetaIncomingEventMiddleware,
      MetaBodyEventMiddleware,
      MetaServerResponseMiddleware
    ])
  })
})
