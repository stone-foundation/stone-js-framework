---
name: stone-js-auth
description: Explains how to protect a Stone.js application with @stone-js/auth (JWT bearer authentication, the auth route option, @Protect, requireAuth and requireScopes, signing tokens with the authenticator service, resolveUser) and @stone-js/authz (abilities with resolveAbility and authorize, the authz route option, @Can, @Policy and definePolicy for record-level rules, AuthorizationError). Load when a route must require a login or a scope, when a caller may only touch their own records, when a protected route answers 401 or 403, or when looking for an Authenticated decorator that does not exist.
---

# Authentication and authorization

Two questions, two modules, asked in this order:

1. **Who is calling?** `@stone-js/auth` reads the bearer token, verifies it, and puts the caller on the
   event. A bad token is a `401`; no token means an anonymous caller, and the route decides if that is
   acceptable.
2. **May they do this?** `@stone-js/authz` answers from what the caller is (an ability) or from the
   record they touch (a policy). A refusal is a `403`.

There is **no `@Authenticated` decorator**. The names are the route option `auth`, the method
decorator `@Protect`, and the guards `requireAuth()` and `requireScopes()`.

## Authenticate

Activate with `@Auth({...})` (or `authBlueprint` in an imperative app), and read the secret from the
environment, never from a literal in the source.

```ts recipe=auth-guards
import { StoneApp } from '@stone-js/core'
import { IncomingHttpEvent } from '@stone-js/http-core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { Auth, Authenticator, Protect, requireScopes } from '@stone-js/auth'
import { EventHandler, Get, Post, Routing } from '@stone-js/router'

@NodeHttp()
@Auth({ secret: process.env.AUTH_SECRET, issuer: 'tasks-api' })
@Routing()
@StoneApp({ name: 'auth' })
export class Application {}

@EventHandler('/tasks')
export class TaskController {
  private readonly authenticator: Authenticator

  constructor ({ authenticator }: { authenticator: Authenticator }) {
    this.authenticator = authenticator // bound by the module, under this alias
  }

  @Post('/login') // issue a token: claims in, signed JWT out
  async login () {
    return { token: await this.authenticator.sign({ sub: 'ada', scope: 'tasks:read' }) }
  }

  @Get('/public')
  open (event: IncomingHttpEvent) { return { user: event.getUser() ?? null } } // anonymous is allowed

  @Get('/me', { auth: true }) // authenticated
  me (event: IncomingHttpEvent) { return { user: event.getUser() } }

  @Get('/', { auth: 'tasks:read' }) // authenticated, holding the scope
  list () { return ['write the skill'] }

  @Post('/', { auth: ['tasks:read', 'tasks:write'] }) // holding both
  create () { return { created: true } }

  @Get('/stats')
  @Protect('tasks:read') // the same declaration, next to the method
  stats () { return { count: 1 } }

  @Post('/archive', { middleware: [requireScopes('tasks:write')] }) // the same, as a guard
  archive () { return { archived: true } }
}

@EventHandler('/admin', { auth: 'admin' }) // a group: every route inside inherits the requirement
export class AdminController {
  @Get('/stats') stats () { return { admin: true } }
}
```

- The token travels as `Authorization: Bearer <jwt>`. A valid one puts its claims on the event;
  `event.getUser()` returns them unless `resolveUser` maps them to your own principal.
- Scopes come from the token's `scope` claim, a space-separated string or an array.
- Answers, with no error handler of your own: no token on a protected route is `401` with
  `{"error":"Authentication required."}`; a bad or expired token is `401` with
  `{"error":"Invalid or expired token."}` (even on a public route, the token is checked as soon as it
  is sent); a missing scope is `403` with `{"error":"Missing required scope(s): tasks:write."}`.
  The errors are `AuthenticationError` and `InsufficientScopeError`: declare an `@ErrorHandler` for them
  to change the body (`stone-js-validation-and-errors`).
- Keys: `stone.auth.secret` (HMAC), or `privateKey` and `publicKey` (PEM), or `jwksUri` to trust an
  external identity provider; plus `issuer`, `audience`, `algorithm`, `expiresIn`, `clockTolerance`.
- `resolveUser: async (claims) => users.findOrCreate(claims.sub)` makes `event.getUser()` your own
  record. It may be asynchronous: the principal is usually a store lookup.
- Declared on a route or a method, the requirement is data that tooling can read (the OpenAPI document
  marks the endpoint as protected). A guard hidden in a middleware list protects just as well but tells
  nothing else about the route.

## Authorize with abilities

An ability states what a kind of caller may do. `@Authz({ resolveAbility })` builds one for each
request from `event.getUser()`; without a resolver everybody is denied. Abilities come from CASL, and
`@stone-js/authz` re-exports `defineAbility`.

```ts recipe=authz-abilities
import { StoneApp } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { Auth } from '@stone-js/auth'
import { Authz, authorize, Can, defineAbility } from '@stone-js/authz'
import { Delete, EventHandler, Get, Put, Routing } from '@stone-js/router'

@NodeHttp()
@Authz({ // written above @Auth: see "Declare Auth before Authz" below
  resolveAbility: (user: any) => defineAbility((can) => {
    can('read', 'Task') // everybody, anonymous included
    if (user?.role === 'editor') { can('update', 'Task') }
    if (user?.role === 'admin') { can('manage', 'all') } // every action on every subject
  })
})
@Auth({ secret: process.env.AUTH_SECRET, issuer: 'tasks-api' })
@Routing()
@StoneApp({ name: 'abilities' })
export class Application {}

@EventHandler('/tasks')
export class TaskController {
  @Get('/') list () { return ['write the skill'] }

  @Delete('/:id', { auth: true, middleware: [authorize('delete', 'Task')] }) // as a guard
  remove () { return { deleted: true } }

  @Put('/:id', { auth: true, authz: { action: 'update', subject: 'Task' } }) // as route data
  update () { return { updated: true } }

  @Delete('/')
  @Can('delete', 'Task') // as method data
  clear () { return { cleared: true } }
}
```

- **Declare Auth before Authz.** The ability is built from the caller, so the module that reads the token
  must run first, and the order is the order the modules are declared in. Class decorators apply from
  the bottom up, so `@Authz` is written **above** `@Auth`; with `@Auth` written above, the ability is built
  for an anonymous caller and every request, the admin's included, is refused with `403`. An imperative
  application lists `authBlueprint` before `authzBlueprint`.
- A denied rule throws `AuthorizationError`, answered `403`. The message names the refused action:
  `You are not allowed to delete Task.` (guard) or `Not allowed to update Task.` (route data).
- Put `auth: true` before the rule when anonymous callers should get `401` and not `403`: an anonymous
  caller has the ability `resolveAbility` gives `undefined`, and the rule alone cannot tell "log in" from
  "not allowed".
- Order of a request: the token is verified and the ability built for every request, then the route's
  `auth` requirement, then its `authz` rule, then its validation: who the caller is, whether they may,
  what they sent. A caller who is refused never has their payload parsed.

## Authorize a record with a policy

An ability cannot say "may update **this** task": that needs the task. A **policy** is a service with
`authorize(event)` that may load the record. `@Policy('name')` registers it, and a route names it with
`authz: 'name'`. Read a route parameter from a policy with `router.findParam(event, 'id')`.

```ts recipe=authz-policy
import { Service, StoneApp } from '@stone-js/core'
import { IncomingHttpEvent } from '@stone-js/http-core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { Auth } from '@stone-js/auth'
import { Policy } from '@stone-js/authz'
import { EventHandler, Put, Routing } from '@stone-js/router'

@NodeHttp()
@Auth({ secret: process.env.AUTH_SECRET, issuer: 'tasks-api' })
@Routing()
@StoneApp({ name: 'policies' })
export class Application {}

@Service({ alias: 'tasks' })
export class TaskService {
  ownerOf (id: string): string | undefined { return { 1: 'ada', 2: 'grace' }[id as '1' | '2'] }
}

@Policy('task.update')
export class UpdateTaskPolicy {
  private readonly tasks: TaskService
  private readonly router: { findParam: (event: IncomingHttpEvent, name: string) => Promise<string | undefined> }

  constructor ({ tasks, router }: { tasks: TaskService, router: UpdateTaskPolicy['router'] }) {
    this.tasks = tasks
    this.router = router
  }

  async authorize (event: IncomingHttpEvent): Promise<boolean> {
    const id = await this.router.findParam(event, 'id')
    return id !== undefined && this.tasks.ownerOf(id) === (event.getUser() as { sub?: string } | undefined)?.sub
  }
}

@EventHandler('/tasks')
export class TaskController {
  @Put('/:id', { auth: true, authz: 'task.update' })
  update () { return { updated: true } }
}
```

- Denied: `403` with `The policy 'task.update' denied this request.` Naming a policy nobody registered
  also denies (a missing policy never reads as permission), with a message that says so.
- Imperatively, wrap the function with `definePolicy` and register the result by name under
  `stone.authz.policies`:

```js recipe=authz-policy-imperative
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { authBlueprint } from '@stone-js/auth'
import { authzBlueprint, definePolicy } from '@stone-js/authz'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'
import { defineRoutes, routerBlueprint } from '@stone-js/router'

export const Application = defineStoneApp({ name: 'policies' }, [routerBlueprint, nodeHttpAdapterBlueprint, authBlueprint, authzBlueprint])

export const updateTask = definePolicy(({ router }) => async (event) => {
  const id = await router.findParam(event, 'id')
  return id === '1' && event.getUser()?.sub === 'ada'
})

// `add` merges one key into the registry. `set('stone.authz', ...)` would replace the whole bucket
// and wipe every policy declared elsewhere (see the stone-js-config skill).
export const policies = defineConfig((blueprint) => {
  blueprint.set('stone.auth.secret', process.env.AUTH_SECRET)
  blueprint.add('stone.authz.policies', { 'task.update': updateTask })
})

export const routes = defineRoutes([
  [() => ({ updated: true }), { path: '/tasks/:id', method: 'PUT', auth: true, authz: 'task.update' }]
])
```

## Pitfalls

- **Unauthenticated on a route that declares `auth` answers 401, but a route that declares nothing is
  open.** Protection is per route (or per group): nothing is private by default. Put the requirement on a
  group (`@EventHandler('/admin', { auth: true })`) so a new route cannot forget it.
- **The module must be activated, or the route is open.** The `auth` and `authz` route options are
  ignored, without a word, by an application that does not activate `@Auth()` and `@Authz()` (or the
  blueprints): a route declaring `auth: true` then answers anonymous callers. Test that a protected
  route refuses an anonymous request (`stone-js-testing`), do not assume it.
- **Never trust `decode`.** The authenticator's `decode(token)` reads a token without verifying it.
  Authorization decisions use verified claims only (`event.getUser()`).
- **Do not rebuild the `stone.authz` bucket.** `blueprint.set('stone.authz', { ... })` replaces it and
  drops every `@Policy` registered so far: every route that names a policy is then denied. Write a leaf
  (`stone.authz.resolveAbility`) or use `add` (`stone-js-config`).
- A token is stateless: logging out or revoking one needs a short `expiresIn` or a deny list of your own,
  kept in a store the application chooses (the framework keeps no state between events).
