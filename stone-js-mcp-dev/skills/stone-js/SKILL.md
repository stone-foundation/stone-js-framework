---
name: stone-js
description: Use when writing, structuring, or reviewing a Stone.js (@stone-js/*) application. Covers the Continuum model, StoneApp bootstrapping, the declarative/imperative paradigms, the three module forms, and blueprint configuration. Read the Pitfalls list before writing code. Pair with the `stone_*` MCP tools from @stone-js/mcp-dev to introspect the live app.
---

# Building with Stone.js

Stone.js is the reference implementation of the Continuum Architecture: an application is an
**act**, `Application = Domain × Context → Resolution`. You write your domain once; the context
(runtime, protocol, caller) applies to it at run time. Stone.js *is* the context.

## Golden rules

- **The domain never imports the platform.** No HTTP/CLI/browser vocabulary leaks into domain code.
  A handler receives the incoming event (an `IncomingHttpEvent` over HTTP) and returns a value; the
  adapter and kernel do the rest.
- **Two paradigms, at parity.**
  - *Declarative*: TC39 decorators, version **2023-11** (`@StoneApp`, `@Routing`, `@Get`, …), with
    `Symbol.metadata`. The toolchain rules around them (which flag, which runner) are in the Pitfalls
    list below, and "Decorators and `tsconfig.json`" explains the flag.
  - *Imperative*: `define*` helpers producing meta-modules `{ module, isClass?, isFactory? }`.
- **Three forms everywhere**: class, factory, and function. The **function form never receives the
  container**; **providers forbid the function form**.
- **All configuration lives on the Blueprint under dotted `stone.*` keys.** It is built once, before
  any event, by introspecting decorators or by imperative meta-modules.
- A class of your application takes the container as its first constructor argument
  (`constructor ({ users })`). Private/protected constructors with a `static create()` are the rule for
  framework modules, not for application classes.
- ESM only (`"type": "module"`). Write JavaScript or TypeScript, and run the tests with `npx stone test`.

## A minimal app

```ts
import { StoneApp } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { IncomingHttpEvent } from '@stone-js/http-core'
import { Controller, Get, Routing } from '@stone-js/router'

@Routing()
@NodeHttp()
@StoneApp({ name: 'my-app' })
export class Application {}

@Controller('/hello')
export class HelloController {
  @Get('/:name?')
  hello (event: IncomingHttpEvent) {
    return { message: `Hello ${event.getParam<string>('name', 'world')}` }
  }
}
```

The application class is the manifest: it names the adapter and turns features on. Routes live on a
controller, exported from a file under `app/`.

The same domain can be served over HTTP, in a Lambda, in the browser, or on the edge: you change the
**adapter**, not the domain. See the `stone-js-adapters` skill.

## Decorators and `tsconfig.json`

The run time and the typings are deliberately different, and that is a permanent decision:

- **At run time, 2023-11 only.** `stone build` compiles with Babel `@babel/plugin-proposal-decorators`
  at `version: '2023-11'`, and the framework's decorators throw a `SetupError` when they are called in
  the legacy form.
- **The published signatures are the legacy ones.** A method decorator such as `@Get` is typed with
  the built-in `MethodDecorator` type, so the type checker needs `experimentalDecorators: true` in
  `tsconfig.json`: every starter sets it, and without it `@Get(...)` fails with `TS1241` and `TS1270`.
  Keep the flag. Do not remove it to "go standard", do not add a second signature, do not add
  `reflect-metadata`.
- **A test runner is where the two meet.** Vitest transpiles with esbuild, which reads the same flag and
  emits the legacy form, so the first decorated class a test imports fails with `SetupError: Class
  decorators must be used with the 2023-11 decorators proposal`. Run the tests with `stone test`, which
  turns the flag off for the runner alone. If you keep your own Vitest config, do the same:

```ts
import { defineConfig } from 'vitest/config'
import { decoratorSemantics } from '@stone-js/testing/vitest'

export default defineConfig({
  esbuild: decoratorSemantics, // experimentalDecorators: false, useDefineForClassFields: true
  test: {
    globals: true,
    include: ['tests/**/*.spec.ts'],
    server: { deps: { inline: ['@stone-js/'] } } // also set by `stone test`; without it `createTestApp` fails
  }
})
```

Both need a Vite that reads the `esbuild` option. Checked with the published 0.8.20 packages on Vite
6.4.6 and 7.3.8; **Vite 8** (Oxc) ignores that option, so both fail there with the same `SetupError`
until the packages handle it: use Vite 6 or 7 for now.

## Workflow

1. **Before writing code, query the framework.** Call the `stone_search`, `stone_concept`,
   `stone_modules`, and `stone_brief` MCP tools (served by `stone mcp`) to confirm the current
   conventions and the right module for the job, instead of guessing from generic Node knowledge.
2. **Inspect the app** with `stone_app`, `stone_routes`, `stone_commands`, `stone_adapters`,
   `stone_providers`, `stone_kernel`, and `stone_config` to see what it actually declares.
3. Reach for an official module rather than re-implementing: validation, auth, authz, resources,
   openapi, testing, realtime, event-bus, queue, cache.
4. **Every bug fix earns a behavioral test** (exercise real behavior, not mocks).

## Pitfalls

Models do not know Stone.js well enough yet, so they invent APIs. The mistakes they make, each as
*never X, always Y* with the file that proves it, are written once, in one list:

- the **Pitfalls** section of this project's context file (`CLAUDE.md`, `AGENTS.md` and the like, written
  by `npx stone mcp --init`), and
- the `stone_best_practices` MCP tool, which returns the same entries.

Read that list before you write code, and again when something fails in a way you did not expect. It is
the place to look first for a 404 that should not be one, a `ContainerError`, an empty body, a decorator
error under the test runner, or a validated value that is not the one you sent.

## Also reject

- Putting HTTP/CLI specifics in the core/domain.
- A second router, or hand-rolled URL parsing: the framework's matchers handle host, method, protocol, and URI.
