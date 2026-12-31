import { TencentScfAdapter } from '../src/TencentScfAdapter'
import { AdapterEventBuilder, IBlueprint } from '@stone-js/core'
import { TencentScfAdapterError } from '../src/errors/TencentScfAdapterError'

vi.mock('@stone-js/core', async () => {
  const actual = await vi.importActual<any>('@stone-js/core')
  return {
    ...actual,
    AdapterEventBuilder: {
      create: vi.fn().mockImplementation(({ resolver }) => ({ resolver }))
    }
  }
})

vi.mock('../RawResponseWrapper', () => {
  return {
    RawResponseWrapper: {
      create: vi.fn().mockImplementation((options) => ({ ...options, __response: true }))
    }
  }
})

describe('TencentScfAdapter', () => {
  let blueprint: IBlueprint
  let adapter: TencentScfAdapter

  beforeEach(() => {
    blueprint = {
      get: vi.fn(),
      set: vi.fn()
    } as unknown as IBlueprint

    adapter = TencentScfAdapter.create(blueprint)
  })

  it('should create an instance via static method', () => {
    expect(adapter).toBeInstanceOf(TencentScfAdapter)
  })

  it('should throw in browser environment when run is called', async () => {
    // simulate browser env
    vi.stubGlobal('window', {})

    await expect(adapter.run()).rejects.toThrow(TencentScfAdapterError)

    // cleanup
    vi.unstubAllGlobals()
  })

  it('should process lambda event and return a raw response', async () => {
    AdapterEventBuilder.create = vi.fn(({ resolver }) => resolver({}))
    const executeHooks = vi.spyOn(adapter as any, 'executeHooks').mockResolvedValue(undefined)

    vi.spyOn(adapter as any, 'resolveEventHandler').mockReturnValue(vi.fn())
    vi.spyOn(adapter as any, 'sendEventThroughDestination').mockResolvedValue({ statusCode: 200 })
    vi.spyOn(adapter as any, 'executeEventHandlerHooks').mockResolvedValue(undefined)

    const handler = await adapter.run()

    expect(executeHooks).toHaveBeenCalledWith('onStart')
    expect(await handler({} as any, {})).toEqual({ statusCode: 200 })
  })
})
