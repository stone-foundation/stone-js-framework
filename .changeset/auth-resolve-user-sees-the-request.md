---
"@stone-js/auth": patch
---

fix(auth): resolveUser is given the request the token arrived on

`stone.auth.resolveUser` received the verified claims and nothing else. Turning a token subject into the application's user often depends on the request: the channel the caller came through, their address, their language, all needed to provision a first account. With the claims alone, an application had to run a second middleware before this one and verify the same token a second time just to learn them.

`resolveUser` is now called with the event as a second argument: `resolveUser(claims, event)`. It is the same event the handler receives later, so `event.getHeader(...)`, `event.getMetadataValue(...)` and the rest are there. The change is additive: a resolver written as `(claims) => ...` keeps working untouched, and the exported option type `AuthOptions['resolveUser']` now declares the second parameter. The README shows the two-argument form and a test runs that example.
