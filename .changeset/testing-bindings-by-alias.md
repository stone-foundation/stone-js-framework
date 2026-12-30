---
"@stone-js/testing": patch
---

fix(testing): a binding in `createTestApp({ bindings })` now replaces a service registered under an alias

A service declared with `@Service({ alias: 'directory' })` (or `defineService(Directory, { alias: 'directory' })`) is stored in the container under its class, and the alias points to it. The container resolves an alias to its class before it looks anything up. The substitution was bound under the alias itself, a key that is never looked at once the alias exists, so `createTestApp({ bindings: { directory: fake } })` was accepted and the real service answered. The test went on, silently, against the real thing.

The substitution is now bound under the key the alias points to, so the fake replaces the service whichever of its two names the code under test asks for. A key that is not an alias is bound as before.

The docs of `bindings` and of `testBindingsProvider` said the fake wins; they now say exactly when: for everything resolved once the providers are registered. A provider that resolves the service inside its own `register()` runs before the substitution and keeps the real one, so resolve it in `boot()` instead.

A test suite that bound an alias and kept the real service without noticing will now run against the fake it wrote.
