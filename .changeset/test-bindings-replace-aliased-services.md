---
"@stone-js/service-container": patch
"@stone-js/testing": patch
---

fix(service-container): a binding written through an alias replaces what the alias names

`createTestApp({ bindings })` could not replace a service registered with an alias. `@Service({ alias })` and `defineService(..., { alias })` register the service once and make the alias point at it, and the container resolves an alias before anything else. A test binding is written with `container.instance(name, value)`, which stored the value under the alias name itself: a second entry that nothing could ever read, because reading goes through the alias to the service. The real service answered, the fake was ignored, and the test passed or failed for the wrong reason.

Reading and writing now agree. `instance()`, `singleton()` and `binding()` resolve an alias to the binding it names before they write, so the new value takes the place of the service itself. Whether the code under test asks for the alias, the prefixed alias or the class, it gets the fake, and without the binding it gets the real service. A key that is not an alias is written as before.

The fix is in the container rather than in `@stone-js/testing`, so the same applies to any code that overrides a binding by its alias. An application that replaces an aliased service in its tests can drop any workaround that bound the class instead.

The new test boots a real application with a class service, a `defineService` class and a `defineService` factory, each with a plain and a prefixed alias, and sends real events through `createTestApp`. The container gets its own tests for the three writers.
