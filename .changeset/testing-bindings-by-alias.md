---
"@stone-js/testing": patch
---

docs(testing): say exactly when a test binding wins, and what a provider's `register()` still sees

The docs of `createTestApp({ bindings })` and of `testBindingsProvider` said that the fake wins. They now say when: for everything resolved once the providers are registered (handlers, middleware, and a provider's `boot()`), including a service registered with `@Service({ alias })`, which the container replaces whichever of its two names the code under test asks for. A provider that resolves the service inside its own `register()` runs before the substitution and keeps the real one: resolve it in `boot()` instead.

The new tests pin this on a real application: a fake bound by alias answers in a handler, a provider's `boot()` sees it under both names of the service, and a service no binding names stays the real one.
