---
"@stone-js/use-react": patch
---

refactor(use-react): `StoneLink` loses its dead `defaultNav` prop, and `to` is deprecated in favour of the route name

`defaultNav` was declared on the props and read nowhere, so passing it did nothing except hand an unknown attribute to the anchor. It is removed, and the compiler now rejects it. `to` (a path, or a named route as an object) says two things in one prop; it is marked `@deprecated` and keeps working. Point a link at a route with `name` (plus `params`, `query`, `hash`), or at an address with `href`.

### Breaking

- Before: `<StoneLink to='/about' defaultNav>`. After: `<StoneLink name='about'>` (or `href='/about'`); `defaultNav` does not exist.
