---
"@stone-js/blog-starters": patch
---

fix(blog-starters): the stateless auth starter answers what its article says

The starter booted, but most of what it claimed was false. Its error handler imported `AuthorizationError` from `@stone-js/auth`, where that class is now `InsufficientScopeError`, so an anonymous call to a guarded route answered `500` instead of `401`. It read the caller with `event.get('user')`, a lookup over the route parameters, the body and the query string: a valid token got an empty `200`, and `/me?user=evil` answered `evil`. `/login` read its body with `event.get('body', {})`, which looks for a field named `body`, so every token was minted for `demo`. And it shipped a public fallback for `JWT_SECRET`, so an app started without one accepted tokens that anyone could forge. Its tests mocked the framework decorators and faked the event, so all of this passed.

The starter now follows the article. The caller is read with `getUser()`, the key comes from `JWT_SECRET` with no default (the app stops at boot without it), and `issuer`, `audience` and `algorithms` are pinned. The redundant error handler is gone (both errors carry their status code), and so is the endpoint that signed a token for any caller: `scripts/mint.mjs` stands in for the issuer. The tests boot the real app with `createTestApp()`, sign their own tokens and set their own secret. `vite` is pinned to 6 in the starter, because Vitest 4 otherwise installs Vite 8 and `stone test` fails on the first decorated class.
