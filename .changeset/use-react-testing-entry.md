---
"@stone-js/use-react": patch
---

feat(use-react): `@stone-js/use-react/testing` mounts a view under the real Stone context

Testing one component meant building the context by hand: a fake container that answers `make` and `has`, a fake router, a fake event. Each application wrote that harness for itself, and each copy drifted from what a page really receives. The repository's own `StoneLink` test was one of them.

`renderPage(element, options)` replaces it. It boots the application in memory with `createTestApp`, dispatches `url` through it, then mounts the element inside the tree a page gets in production: the real container, a real router with the application's routes, a real `IncomingBrowserEvent`, and the registered view providers. `useContainer()`, `useRouter()`, `useRoute()`, `useEvent()`, `useData()`, `useService()` and `StoneLink` behave as they do in the application. It resolves with what Testing Library's `render` returns, and ships no assertion, matcher or snapshot format.

```tsx
await renderPage(<Note />, { url: '/notes/1', data: { title: 'Hello' }, bindings: { clock } })
```

It is a separate entry because an application bundle has no business carrying it. `@stone-js/testing` and `@testing-library/react` are optional peer dependencies of `@stone-js/use-react`, needed only by whoever imports `@stone-js/use-react/testing`. Dispatching `url` also runs that route's own loader, with your `bindings`, and a page declared without a `name` cannot be linked to by name: the README says both.

Nothing changes for an application that does not import the new entry.
