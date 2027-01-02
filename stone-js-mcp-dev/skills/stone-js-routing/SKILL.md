---
name: stone-js-routing
description: Use when adding or changing routes, controllers, or HTTP endpoints in a Stone.js app with @stone-js/router. Covers the routing decorators, controllers, route groups, middleware, and the universal (node/browser) router. Verify live routes with the `stone_routes` MCP tool.
---

# Routing in Stone.js

`@stone-js/router` is a universal router (node and browser). Enable it on the app with `@Routing()`,
then declare routes with decorators or imperative definitions. Routing is platform-agnostic: the
same routes answer over any HTTP adapter.

## Controllers and groups

Enable the router on the app with `@Routing()`. Routes are declared on a class decorated with
`@Controller('/prefix')` (or `@EventHandler()`, its twin): put `@Get`, `@Post`, `@Put`, `@Patch`,
`@Delete`, `@Options`, `@Any`, or `@Match` on its methods. In a React application, `@Page` from
`@stone-js/use-react` declares a view route; the router has no `@Page`. A method decorator on any
other class, the `@StoneApp` class included, registers nothing.

```ts
import { StoneApp } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { IncomingHttpEvent } from '@stone-js/http-core'
import { Controller, Get, Post, Routing } from '@stone-js/router'
import { UserService } from './UserService' // registered with `@Service({ alias: 'users' })`

@Routing()
@NodeHttp()
@StoneApp({ name: 'my-app' })
export class Application {}

@Controller('/api/users')
export class UserController {
  private readonly users: UserService

  constructor ({ users }: { users: UserService }) { this.users = users }

  @Get('/')            // GET /api/users
  index () { return this.users.all() }

  @Post('/')           // POST /api/users
  create (event: IncomingHttpEvent) { return this.users.create(event.getBody()) }

  @Get('/:id')         // GET /api/users/:id
  show (event: IncomingHttpEvent) { return this.users.find(event.getParam('id')) }
}
```

## Key points

- A handler returns a plain value; the response is built by the layers, not by you.
- Bind path params, apply per-route `middleware`, set `rules` (param regexps), `defaults`, and
  `bindings` on the route definition; all are introspectable.
- The router is also the app's kernel event handler when `@Routing()` is set.
- Prefer decorators, but the imperative form (route definitions under `stone.router.definitions`)
  is available and equivalent.

## Verify with the MCP tools

After adding routes, call `stone_routes` to confirm the resolved tree (path, methods, name,
handler, middleware). Use `stone_kernel` to see the middleware pipeline that every route traverses.
When unsure of an option, `stone_search` the knowledge base or read `stone_brief` for the full brief.

## Do not

- Do not read the request/response as platform objects in a handler; use the incoming event's accessors
  (`getBody()`, `getParam()`, `getHeader()`). `event.get(key)` is a lookup of one field named `key`, not the request.
- Do not hand-roll URL parsing or a second router; the framework's matchers handle host, method,
  protocol, and URI.
