import { BindingValue, defineServiceProvider, IContainer, StoneBlueprint } from '@stone-js/core'

/** What a test substitutes into the container: a value or instance, by alias. */
export type TestBindings = Record<string, BindingValue>

/**
 * A provider that substitutes bindings in the container.
 *
 * Overriding through a provider rather than through a back door means the substitution happens where
 * every other registration happens, in the container the kernel builds for each event. A fake stays
 * a fake for the whole dispatch, and the code under test resolves it exactly as it resolves the real
 * one: nothing in the application knows it is being tested.
 *
 * Registered after the application's own providers, so the fake wins over what it replaces for
 * everything that resolves it once the providers are registered: handlers, middleware, and a provider's
 * `boot()`. A provider that resolves the service inside its own `register()` runs before this one and
 * has already received the real service. It binds unconditionally for the same reason: substituting is
 * the entire point.
 *
 * A key is looked up the way the container looks it up. A service registered with
 * `@Service({ alias })` is stored under its class and the alias points to it, so the fake is bound
 * under that class: it replaces the service whichever of the two names the code under test asks for.
 *
 * @param bindings - The values to bind, by alias (or by any other key the container resolves).
 * @returns A blueprint fragment registering the provider.
 */
export function testBindingsProvider (bindings: TestBindings): Partial<StoneBlueprint> {
  return defineServiceProvider((container: IContainer) => ({
    register: () => {
      for (const [alias, value] of Object.entries(bindings)) {
        // A service registered with `@Service({ alias })` is stored under its class, and the container
        // resolves an alias to its class before any lookup: bind under the class the alias points to,
        // or the fake is never found and the real service answers, silently.
        container.instance(container.getAliasKey(alias) ?? alias, value)
      }
    }
  }))
}
