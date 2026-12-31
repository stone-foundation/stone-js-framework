import { GET } from '@stone-js/router'
import { ReactRuntime } from '../../src/ReactRuntime'
import { Snapshot } from '../../src/decorators/Snapshot'
import { UseReact } from '../../src/browser/decorators/UseReact'
import { UseReact as ServerUseReact } from '../../src/server/decorators/UseReact'
import { useReactBlueprint } from '../../src/browser/options/BrowserUseReactBlueprint'
import { setMetadata, addMetadata, LIFECYCLE_HOOK_KEY, addBlueprint, containerOf } from '@stone-js/core'
import { useReactBlueprint as serverUseReactBlueprint } from '../../src/server/options/ServerUseReactBlueprint'
import { REACT_PAGE_KEY, REACT_ADAPTER_ERROR_PAGE_KEY, REACT_ERROR_PAGE_KEY, REACT_PAGE_LAYOUT_KEY, REACT_VIEW_PROVIDER_KEY, STONE_REACT_APP_KEY } from '@stone-js/use-react-core'

/* eslint-disable @typescript-eslint/no-extraneous-class */

// Mocks
vi.mock('@stone-js/core', async (importOriginal) => {
  const actual: any = await importOriginal()
  return {
    ...actual,
    addMetadata: vi.fn(() => {}),
    setMetadata: vi.fn(() => {}),
    addBlueprint: vi.fn(() => {}),
    containerOf: vi.fn(() => undefined),
    classDecoratorLegacyWrapper: vi.fn((fn: Function) => {
      fn(class {}, { kind: 'class' })
      return fn
    })
  }
})

describe('UseReact', () => {
  it('should call setMetadata and addBlueprint with provided options', () => {
    const options: any = { foo: 'bar' }
    UseReact(options)(class {})
    ServerUseReact(options)(class {})

    expect(setMetadata).toHaveBeenCalledWith(
      expect.any(Object),
      STONE_REACT_APP_KEY,
      { isComponent: true, isClass: true }
    )

    expect(setMetadata).toHaveBeenCalledWith(
      expect.any(Object),
      STONE_REACT_APP_KEY,
      { isComponent: true, isClass: true }
    )

    expect(addBlueprint).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Object),
      useReactBlueprint,
      { stone: { useReact: options } }
    )

    expect(addBlueprint).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Object),
      serverUseReactBlueprint,
      { stone: { useReact: options } }
    )
  })

  it('should use empty options if none are passed', () => {
    UseReact()(class {})
    ServerUseReact()(class {})

    expect(addBlueprint).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      useReactBlueprint,
      { stone: { useReact: {} } }
    )

    expect(addBlueprint).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      serverUseReactBlueprint,
      { stone: { useReact: {} } }
    )
  })
})

describe('Snapshot decorator', () => {
  /**
   * What the container that built a service answers: a runtime, or nothing bound. The behaviour of the
   * decorator with the real kernel and two requests at once is pinned in
   * `regressions/snapshot-belongs-to-its-event.spec.ts`.
   */
  const builtWith = (runtime?: object, service: object = {}): object => {
    vi.mocked(containerOf).mockImplementation((instance) => instance !== service
      ? undefined
      : { bound: () => runtime !== undefined, make: () => runtime } as any)
    return service
  }

  it('should call snapshot on the ReactRuntime of the container that built the service', async () => {
    const spy = vi.fn(async (_name: string, run: () => unknown) => await run())

    const decorated = Snapshot('test.snapshot')(async function () {
      return 'data'
    }, { kind: 'method', name: 'testMethod' } as any, {}) as any

    expect(await decorated.call(builtWith({ snapshot: spy }))).toBe('data')
    expect(spy).toHaveBeenCalledWith('test.snapshot', expect.any(Function))
  })

  it('should infer name if not provided, for each class the method is called on', async () => {
    const spy = vi.fn(async (_name: string, run: () => unknown) => await run())
    class Example {}
    class Other {}

    const decorated = Snapshot()(async function () {
      return 'data'
    }, { kind: 'method', name: 'show' } as any, {}) as any

    await decorated.call(builtWith({ snapshot: spy }, new Example()))
    await decorated.call(builtWith({ snapshot: spy }, new Other()))

    expect(spy).toHaveBeenNthCalledWith(1, 'Example.show', expect.any(Function))
    expect(spy).toHaveBeenNthCalledWith(2, 'Other.show', expect.any(Function))
  })

  it('should run the method when there is no runtime to write to', async () => {
    const run = vi.fn(async () => 'data')
    const decorated = Snapshot()(run, { kind: 'method', name: 'show' } as any, {}) as any

    expect(await decorated.call(builtWith(undefined))).toBe('data')
    expect(await decorated.call({})).toBe('data')
    expect(run).toHaveBeenCalledTimes(2)
  })
})
