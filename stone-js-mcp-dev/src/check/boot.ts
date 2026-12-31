import { describeApp } from '../appContext'
import type { IBlueprint, StoneFactory } from '@stone-js/core'
import type { BootFailure, CheckSnapshot } from './declarations'

/** What an application's modules can be handed over as: the list itself, or what produces it. */
export type CheckModules = unknown[] | (() => unknown[] | Promise<unknown[]>)

/** What {@link bootForCheck} needs. */
export interface BootForCheckOptions {
  /**
   * `stoneApp` from the application's own `@stone-js/core`.
   *
   * Passed in rather than imported, so that the blueprint is built by the same copy of the framework
   * the application runs on, whichever copy this package would have resolved by itself.
   */
  stoneApp: (options: { modules: unknown[] }) => StoneFactory<any, any>
  /** The application's modules, or a function that loads them (a module that throws on load is reported, not fatal). */
  modules: CheckModules
  /** Imperative configuration, run the way `stoneApp().configure()` runs it. */
  configure?: (blueprint: IBlueprint) => void
}

/**
 * What JSON holds of a value, as data: what it would be after being written to a file and read back.
 *
 * @param read - Reads the value, so that a getter that throws is caught like a value JSON cannot write.
 * @returns The data, or `undefined` when JSON holds nothing of it (a function, `undefined`) or cannot
 *   write it (a reference to itself, a BigInt, a getter that throws).
 */
function plain (read: () => unknown): unknown {
  try {
    const text = JSON.stringify(read())
    return text === undefined ? undefined : JSON.parse(text)
  } catch {
    return undefined
  }
}

/**
 * The metadata of an error as plain data. When some of it cannot be written as JSON, the entries
 * that can are kept, so that the `docs` and `where` an error names still reach the check: a
 * snapshot is meant to answer, whatever the error it holds carries.
 */
function plainMetadata (metadata: object): Record<string, unknown> {
  const whole = plain(() => metadata)
  if (whole !== undefined) { return whole as Record<string, unknown> }

  const kept = Object.keys(metadata)
    .map((key) => [key, plain(() => (metadata as Record<string, unknown>)[key])] as const)
    .filter(([, value]) => value !== undefined)

  return Object.fromEntries(kept)
}

/** What an error says about itself, as plain data that survives being written to a file. */
function describeFailure (error: unknown): BootFailure {
  const failure = error as { name?: unknown, message?: unknown, code?: unknown, metadata?: unknown }
  const metadata = failure.metadata

  return {
    name: typeof failure.name === 'string' ? failure.name : 'Error',
    message: typeof failure.message === 'string' ? failure.message : String(error),
    ...(typeof failure.code === 'string' ? { code: failure.code } : {}),
    ...(typeof metadata === 'object' && metadata !== null ? { metadata: plainMetadata(metadata) } : {})
  }
}

/**
 * Assemble an application's blueprint, and stop before anything starts.
 *
 * It runs the real thing, `StoneFactory.run()`: the decorators are read, the blueprint middleware runs,
 * the providers are registered, and every hook that fires when the blueprint is prepared fires, among
 * them the router's, which refuses a duplicate route. The one difference is the last step. Where the
 * application would resolve its adapter and listen, the adapter that is resolved here does nothing, so
 * no port is bound and no event is read, whatever the application's adapters are, and even when it has
 * none.
 *
 * The configuration is taken the moment the blueprint is prepared and before any other hook runs, so
 * that an error raised by a later hook (the router's, for a duplicate route) still leaves a complete
 * snapshot behind. When the build stops earlier than that, the snapshot is what had been assembled and
 * says so with `complete: false`, because a blueprint that is missing a key may only not have got there yet.
 *
 * It never throws: what stopped the application is the answer, and it is returned.
 *
 * @param options - The application's modules and the framework to build them with.
 * @returns What the build left behind.
 */
export async function bootForCheck (options: BootForCheckOptions): Promise<CheckSnapshot> {
  let blueprint: IBlueprint | undefined
  let snapshot: CheckSnapshot['context']

  /**
   * First of the hooks that fire when the blueprint is prepared. It records the configuration, then
   * swaps the adapter for one that does nothing, which is the only change made to the application.
   */
  const seal = ({ blueprint: prepared }: { blueprint: IBlueprint }): void => {
    snapshot = describeApp(prepared)
    prepared.set('stone.adapter.resolver', () => ({ run: async () => undefined }))
  }

  try {
    const modules = typeof options.modules === 'function' ? await options.modules() : options.modules

    await options
      // A copy, because `configure` adds to the list it is built from and the caller's list is not ours to change.
      .stoneApp({ modules: [...modules] })
      .configure((current: IBlueprint) => {
        blueprint = current
        options.configure?.(current)
        // First in line, whatever else was registered: a later hook may be the one that throws.
        current.set('stone.lifecycleHooks.onBlueprintPrepared', [seal, ...current.get<unknown[]>('stone.lifecycleHooks.onBlueprintPrepared', [])])
      })
      .run()

    return { context: snapshot, complete: snapshot !== undefined }
  } catch (error) {
    // Not prepared: what was assembled so far, when there is anything.
    const complete = snapshot !== undefined
    const context = snapshot ?? (blueprint === undefined ? undefined : describeApp(blueprint))

    return { ...(context === undefined ? {} : { context }), complete, failure: describeFailure(error) }
  }
}
