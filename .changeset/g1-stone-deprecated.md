---
"@stone-js/core": patch
"@stone-js/starters": patch
"@stone-js/use-react": patch
---

refactor(core): `@Stone` and `defineStone` are deprecated, and no starter, example or page teaches them

`@Stone` and `defineStone` are pure aliases of `@Service` and `defineService`: same behaviour, same options. Two names for one thing is what the freeze removes. Both stay exported and are marked `@deprecated` with the replacement named; they are removed in 1.0.0. The `@Stone` JSDoc also showed an `@Injectable` example that does not exist; it is replaced.

The starters, the lab, the `@stone-js/use-react` README and the documentation now use `Service` and `defineService`.

### Breaking

- Before: `@Stone({ alias: 'users' })` and `defineStone(UserRepository, { alias: 'users' })`. After: `@Service({ alias: 'users' })` and `defineService(UserRepository, { alias: 'users' })`. The old forms keep working until 1.0.0.
