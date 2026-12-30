---
"@stone-js/starters": patch
---

fix(starters): the full starters agree with their API on the password route, the error statuses, the hook names and the session lifetime

Six leftovers of the previous full-service fix, each with a behavioural test in the suites of both paradigms (red before, green after).

**The React starters called `PATCH /change-password`, a route the API does not have.** The API changes a password with `POST /change-password`. `SecurityClient.changePassword` in `full-react-declarative` and `full-react-imperative` now posts. The suites bring a small page of their own that asks the application's real `SecurityService` to change the password, and check that the API received a `POST` carrying the visitor's token and the passwords (on the previous code the API answered 404 to the `PATCH`).

**Error pages answered the wrong status.** `UnauthorizedErrorPage` of `full-react-declarative` set 403; an unauthorized page is 401. In `full-react-imperative` the Unauthorized, Forbidden and Default pages set no status, so they rendered under 500 while the declarative twin set one. Both twins now answer 401, 403 and 500 for the three pages. The ForbiddenError page could not be reached by anything, so the Axios client of both starters now turns an API answer of 403 into a `ForbiddenError`, as it already did for 401 and `UnauthorizedError`.

**`full-service-imperative` registered `onKernelMiddlewareProcessed` under the name `'onTerminate'`.** The demo listener, which reads a pipeline context, was called at the end of the event with the container instead, and the kernel never reported a processed middleware. It is registered under its own name, so both twins log the same lines. The demo hooks still print header names only.

**A session lasted 3.6 seconds, and nothing enforced it.** `SessionService` set `expiresAt` to `Date.now() + 3600` (milliseconds) while the token lives `security.jwt.expiresIn` seconds, and `extend` was handed that number of seconds as milliseconds. A session now lasts as long as its token (the lifetime is converted to milliseconds in `SecurityService`), `authenticate` refuses a session whose expiry has passed, and a sign-in after the expiry opens a new session instead of extending the old one. The tests hold the clock (only `Date` is faked) and check a token that works until its lifetime ends and not after.

**A password change left the other sessions open.** Whoever held the old password stayed signed in. `POST /change-password` now closes every other open session of the user and keeps the session of the request open, so the caller stays signed in. A change that is refused closes nothing. The test signs one account in from two devices.

**`POST /users` is kept, and the README says why.** The `full-react-declarative` starter has a "New User" page that calls it, so it stays. The starters have no roles: it creates a profile with no password for any signed-in user. The READMEs of both full-service starters now say so and say what a real application adds.
