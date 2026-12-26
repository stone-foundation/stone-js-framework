---
"@stone-js/i18n": patch
---

feat(i18n): a `useT` hook for React views, at `@stone-js/i18n/react`

A page or a service takes `{ i18n }` from the container and calls `this.i18n.forNamespace(...)`. A React view has no constructor, so every application wrote the same eight lines: take the service from the container, derive a translator, memoise it. They are now a hook, `useT(namespaces?)`, taking a namespace, a list tried in order, or none for the default namespace.

It reads the service from the container of the render in progress, so on the server each request translates in its own locale, and it derives the translator once per service, namespaces and locale: a re-render allocates nothing and a locale change hands the view a translator for the new locale.

It is its own entry point (`./react`), so the main entry point still never loads React: the runtime bundle and the type barrel are unchanged. `react` and `@stone-js/use-react-core` are optional peers, needed only by the applications that import it. `@stone-js/use-react` and `@stone-js/use-react-native` both depend on `@stone-js/use-react-core`.
