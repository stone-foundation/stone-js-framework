import { IncomingEventMiddleware } from '../../src/middleware/IncomingEventMiddleware'
import { ReactNativeAdapterError } from '../../src/errors/ReactNativeAdapterError'

const blueprint: any = { get: (_key: string, fallback: unknown) => fallback }

const contextWith = (over: Record<string, unknown> = {}): any => ({
  rawEvent: { url: '/home' },
  executionContext: { resolveUrl: (url: string) => new URL(url, 'stone://app/') },
  incomingEventBuilder: { add: vi.fn().mockReturnThis() },
  ...over
})

describe('IncomingEventMiddleware', () => {
  it.each([
    ['the navigation intent', { rawEvent: undefined }],
    ['the navigation source', { executionContext: undefined }],
    ['the event builder', { incomingEventBuilder: undefined }]
  ])('refuses to translate anything without %s', async (_name, missing) => {
    const next = vi.fn()

    await expect(new IncomingEventMiddleware({ blueprint }).handle(contextWith(missing), next)).rejects.toThrow(ReactNativeAdapterError)
    expect(next).not.toHaveBeenCalled()
  })

  it('carries an intent without metadata as an empty record, never as undefined', async () => {
    const context = contextWith()

    await new IncomingEventMiddleware({ blueprint }).handle(context, async () => context.incomingEventBuilder)

    expect(context.incomingEventBuilder.add).toHaveBeenCalledWith('metadata', {})
  })
})
