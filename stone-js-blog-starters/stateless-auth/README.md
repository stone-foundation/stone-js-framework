# Stateless auth

A Stone.js starter that **verifies a token at the boundary instead of holding a session**: the
recipe from [Stateless auth at the edge](https://stonejs.dev/blog/stateless-auth-at-the-edge).

A client sends a signed JWT in `Authorization: Bearer`. `@Auth()` verifies it before routing, the
verified principal rides the event, and a guard on the route decides who gets in. Nothing is stored
between requests, so there is no session table, no sticky server and no cache to scale.

## What is in it

| File | What it shows |
|---|---|
| `app/Application.ts` | `@Auth()` enables the module. The adapter line (`@NodeHttp`) is the only one that names where the app runs |
| `app/configurations/AuthConfiguration.ts` | The key and what a token must claim: `secret` from `JWT_SECRET`, `issuer`, `audience`, `algorithms` |
| `app/ProfileController.ts` | `GET /me`, protected with the route option `{ auth: true }`, answers the verified principal |
| `app/TaskController.ts` | `GET /tasks` with `requireAuth()`, `POST /tasks` with `requireScopes('tasks:write')` |
| `scripts/mint.mjs` | Stands in for the service that issues tokens, so you can try the app locally |

| Request | Answer |
|---|---|
| no token on a guarded route | `401` |
| a token that fails verification (bad signature, expired, wrong issuer, wrong audience, wrong algorithm) | `401`, on every route, guarded or not |
| a valid token without the required scope | `403` |
| a valid token | `200` / `201` |

The caller is read with `event.getUser()` and only with that. `event.get('user')` is a lookup over
route parameters, the body and the query string, so a request to `/me?user=admin` would answer
`admin`. The tests send exactly that and check the answer is still the token's subject.

## Run it

```bash
npm install
export JWT_SECRET=$(openssl rand -hex 32)   # the app refuses to boot without one
npm run dev                                 # http://localhost:8080 (PORT=3000 npm run dev for another port)
```

There is no default secret on purpose: a default would be a published key that lets anyone forge a
token. With `JWT_SECRET` unset the app does not start: it fails at boot with
`EnvError: Value for JWT_SECRET is required.`

In a second terminal, with the same `JWT_SECRET` exported, mint a token and call the app:

```bash
TOKEN=$(npm run --silent token)                        # ana, scopes tasks:read tasks:write, valid for one hour
READ_ONLY=$(npm run --silent token -- bob tasks:read)  # npm run token -- <subject> "<scopes>"

curl -i localhost:8080/me                                                   # 401  no token
curl -i localhost:8080/me    -H "authorization: Bearer $TOKEN"              # 200  the principal
curl -i localhost:8080/me    -H "authorization: Bearer nope"                # 401  invalid token
curl -i localhost:8080/tasks -H "authorization: Bearer $READ_ONLY"          # 200  any valid token
curl -i -X POST localhost:8080/tasks -H "authorization: Bearer $READ_ONLY" \
     -H 'content-type: application/json' -d '{"title":"Ship it"}'           # 403  no tasks:write
curl -i -X POST localhost:8080/tasks -H "authorization: Bearer $TOKEN" \
     -H 'content-type: application/json' -d '{"title":"Ship it"}'           # 201  {"created":"Ship it","by":"ana"}
```

To run the built server instead: `npm run build`, then `npm run preview` (it serves `dist/server.mjs`).

## Test

```bash
npm test
```

The tests boot the real application in memory with `createTestApp()` and send real events through
the kernel, so a guard that does not guard fails them. They sign their own tokens with `jose`, as an
outside issuer would, and set their own `JWT_SECRET`; the app ships none.

`vite` is pinned in `devDependencies` on purpose: Vitest would otherwise install Vite 8, which does
not run Stone.js decorators under `stone test`.

## Make it yours

- **Tokens from another service.** In `AuthConfiguration`, replace `secret` with `publicKey` (a PEM)
  or `jwksUri`, and set `issuer`, `audience` and `algorithms` to what that service puts in its
  tokens. Delete `scripts/mint.mjs`.
- **Your own user.** `@Auth({ resolveUser: async (claims) => ... })` maps the token's claims to your
  user, on every request that carries a valid token. Throw an `AuthenticationError` from it to
  reject an unknown account with a `401`.
- **What a caller may do**, beyond scopes: [Authorization](https://stonejs.dev/docs/extensions/authorization).
- **Another runtime.** Swap the adapter line. The guards and handlers do not change.

## What it does not do

- **It does not issue tokens.** The app only verifies. `scripts/mint.mjs` is a local stand-in for the
  service that knows who the caller is. There is no login endpoint, on purpose: one that signs a
  token for any caller would be a way to forge one.
- **No token means anonymous, not rejected.** A request without a token reaches any route that has
  no guard. Put `requireAuth()`, `requireScopes()` or `auth` on every route that needs a caller.
- **A check you did not configure is not made.** This starter sets `issuer`, `audience` and
  `algorithms`. Without them a validly signed token is accepted whatever it names.
- **A token with no `exp` never expires.** Make your issuer always set it. `sign()` does, one hour
  by default.
- **There is no revocation.** A verified token is valid until it expires, because nothing is stored
  that could say otherwise. Keep lifetimes short, and let `resolveUser` reject an account that must
  stop at once.
- **A `jwksUri` costs a fetch per request.** The framework keeps no state between events, so the
  provider's key set is fetched again for each request. A `secret` or a PEM `publicKey` verifies
  with no network call.
- **Scopes come from the `scope` claim only**, as a space-separated string or an array.
- **One credential, over HTTP.** It reads a Bearer JWT from the `Authorization` header. It does not
  read cookies or API keys, introspect opaque tokens, or provide a refresh endpoint. A CLI command
  is not covered either.
- **It stores nothing and validates no input.** `POST /tasks` echoes a title and the caller. A real
  app writes to a store of its own and validates the body (see the isomorphic validation starter).

## Learn more

- [Stateless auth at the edge](https://stonejs.dev/blog/stateless-auth-at-the-edge), the article this starter goes with
- [Auth](https://stonejs.dev/docs/extensions/auth), the full API
- [Authorization](https://stonejs.dev/docs/extensions/authorization), what a caller may do
