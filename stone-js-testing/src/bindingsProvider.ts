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
 * A name that is an alias of a service (`@Service({ alias })`, or `defineService`) replaces that service
 * itself, so the code under test gets the fake whether it asks for an alias, a prefixed alias or the class.
 *
 * @param bindings - The values to bind, by alias.
 * @returns A blueprint fragment registering the provider.
 */
export function testBindingsProvider (bindings: TestBindings): Partial<StoneBlueprint> {
  return defineServiceProvider((container: IContainer) => ({
    register: () => {
      for (const [alias, value] of Object.entries(bindings)) {
        // `instance` binds under the key an alias names, so a service registered with `@Service({ alias })`
        // is replaced and not shadowed (the container resolves an alias before any lookup).
        container.instance(alias, value)
      }
    }
  }))
}
