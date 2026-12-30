---
name: stone-js-config
description: Explains how a Stone.js app is configured, the Blueprint and its dotted stone.* keys, options on @StoneApp, @Configuration and defineConfig (priority, afterConfigure, live), reading values through the injected config or blueprint, activating a module with its decorator or its blueprint (and what happens when neither is done), why blueprint.set on an object replaces everything under that key, and when the Blueprint may be written. Load when adding or changing a setting, when a module option seems ignored, when a registry such as policies or schemas goes missing after a configuration, or when choosing between decorators and define* helpers for setup.
---

# Configuration: the Blueprint

All configuration lives on **one manifest, the Blueprint**, addressed by dotted `stone.*` keys. It is
assembled **once, before the first event**, from decorators and `define*` modules, `@StoneApp` options
and configuration classes. The kernel then reads it for every event.

| Namespace | Holds |
|---|---|
| `stone.name`, `stone.logger`, `stone.<yours>` | the app itself and **your own** settings (pick a namespace, never reuse a framework one) |
| `stone.adapter.*` | the platform adapter (url, commands, `alias`, `platform`) |
| `stone.kernel.*` | the event handler, middleware, error handlers |
| `stone.router.*`, `stone.keyRouting.*` | routing |
| `stone.<module>.*` | each module: `stone.auth`, `stone.authz`, `stone.validation`, `stone.i18n`, ... |
| `stone.builder.*` | the build (the keys of `stone.config.mjs`, see `stone-js-build-and-cli`) |

Call the `stone_config` MCP tool to read the resolved Blueprint of the real app, and `stone_search` for
the options of a module, before guessing a key.

## Where a value is set

1. **Options of `@StoneApp`** (or the first argument of `defineStoneApp`): literal values, written
   under `stone.*` for you.
2. **A configuration class**, `@Configuration()` or `defineConfig(fn)`: code that receives the
   Blueprint. Use it when a value is computed, read from the environment or a remote source, or merged.
   Export it from a file under `app/`; it is found by the scan, nothing registers it.
3. **A module's decorator** (`@Auth({ secret })`): the same as writing its keys.

```ts recipe=config-keys
import { Configuration, IBlueprint, StoneApp } from '@stone-js/core'
import { getNumber } from '@stone-js/env'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { EventHandler, Get, Routing } from '@stone-js/router'

@NodeHttp()
@Routing()
@StoneApp({ name: 'tasks', tasks: { pageSize: 20, flags: { beta: false } } })
export class Application {}

@Configuration()
export class TasksConfiguration {
  configure (blueprint: IBlueprint): void {
    // One leaf at a time: the rest of stone.tasks is left alone.
    blueprint.set('stone.tasks.pageSize', getNumber('TASKS_PAGE_SIZE', { default: 20 }))
  }
}

@EventHandler('/settings')
export class SettingsController {
  private readonly config: IBlueprint

  constructor ({ config }: { config: IBlueprint }) {
    this.config = config
  }

  @Get('/')
  show () {
    return {
      pageSize: this.config.get<number>('stone.tasks.pageSize', 20), // always give a default
      beta: this.config.get<boolean>('stone.tasks.flags.beta', false)
    }
  }
}
```

`config` and `blueprint` are both injected. Read with a default, always: a missing key must not surprise.
A reading helper from `@stone-js/env` (`getString`, `getNumber`, `getBoolean`, each with
`{ default }`) reads `process.env` and the `.env` files the CLI loads.

The imperative form is the same manifest:

```js recipe=config-imperative
import { defineConfig, defineStoneApp, ConfigurationPriority } from '@stone-js/core'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'
import { defineRoutes, routerBlueprint } from '@stone-js/router'

export const Application = defineStoneApp({ name: 'tasks', tasks: { pageSize: 20 } }, [routerBlueprint, nodeHttpAdapterBlueprint])

// Lowest priority runs first: Sources (0), App (10, the default), Module (20). afterConfigure runs
// once every configuration has been applied.
export const fromSources = defineConfig(
  (blueprint) => { blueprint.add('stone.tasks.order', ['sources']) },
  { priority: ConfigurationPriority.Sources }
)
export const fromApp = defineConfig((blueprint) => { blueprint.add('stone.tasks.order', ['app']) })
export const fromModule = defineConfig(
  {
    configure: (blueprint) => { blueprint.add('stone.tasks.order', ['module']) },
    afterConfigure: (blueprint) => { blueprint.add('stone.tasks.order', ['after']) }
  },
  { priority: ConfigurationPriority.Module }
)

export const routes = defineRoutes([
  [({ config }) => () => ({ order: config.get('stone.tasks.order') }), { path: '/order', method: 'GET', isFactory: true }]
])
```

`defineConfig` here is the one from `@stone-js/core` (it configures the app). The build file uses
`defineBuilderConfig` from `@stone-js/cli`.

## `set` on an object replaces the bucket

`blueprint.set(key, value)` **replaces** whatever is at `key`. With an object, that wipes everything
other code put under it: the policies a `@Policy` registered, the schemas a `@ValidationSchema`
registered, the catalogs the build discovered, the handlers of key routing.

```ts recipe=config-replaces-the-bucket
import { Configuration, IBlueprint, StoneApp } from '@stone-js/core'
import { Authz, Policy } from '@stone-js/authz'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { EventHandler, Get, Routing } from '@stone-js/router'

@NodeHttp()
@Authz()
@Routing()
@StoneApp({ name: 'bucket' })
export class Application {}

@Policy('always')
export class AlwaysPolicy {
  authorize (): boolean { return true }
}

@Configuration()
export class WrongConfiguration {
  configure (blueprint: IBlueprint): void {
    // Replaces the whole stone.authz bucket, the registry of @Policy classes included.
    blueprint.set('stone.authz', { resolveAbility: undefined })
  }
}

@EventHandler('/docs')
export class DocsController {
  @Get('/', { authz: 'always' })
  show () { return 'granted' } // now answers 403: "no policy is registered under that name"
}
```

The route answers `403` with `no policy is registered under that name`, while the policy is declared
and exported. The fix is to write the keys one by one, or to merge:

| Write | Result |
|---|---|
| `blueprint.set('stone.authz.resolveAbility', fn)` | sets that leaf, leaves the rest |
| `blueprint.add('stone.authz', { resolveAbility: fn })` | merges into the existing object |
| `blueprint.add('stone.authz.policies', { name: policy })` | merges into the registry |
| `blueprint.set('stone.authz', { ... })` | replaces everything under `stone.authz` |
| `blueprint.setIf(key, value)` | sets only when the key is absent |

Decorators are safe because a decorator's blueprint is merged, not assigned. The same rule holds for
every bucket a decorator or a plugin fills.

## Activate a module: its decorator OR its blueprint

A module does nothing until it is activated, and there are exactly two ways, equivalent:

```ts recipe=config-activation
import { z } from 'zod'
import { defineStoneApp, StoneApp } from '@stone-js/core'
import { NodeHttp, nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'
import { Validation, validationBlueprint } from '@stone-js/validation'
import { defineRoutes, EventHandler, Post, Routing, routerBlueprint } from '@stone-js/router'

export const NewTask = z.object({ title: z.string().min(1) })

// 1. Declarative: the module's decorator.
@NodeHttp()
@Validation()
@Routing()
@StoneApp({ name: 'activated' })
export class Application {}

// 2. Imperative: the module's blueprint, listed where the decorators would be.
export const ImperativeApplication = defineStoneApp({ name: 'activated' }, [routerBlueprint, nodeHttpAdapterBlueprint, validationBlueprint])

@EventHandler('/tasks')
export class TaskController {
  @Post('/', { validation: NewTask })
  create () { return { created: true } }
}

export const imperativeRoutes = defineRoutes([
  [() => ({ created: true }), { path: '/tasks', method: 'POST', validation: NewTask }]
])
```

- **A module that is not activated does not complain.** Its route options are silently ignored: a route
  declaring `validation: NewTask` on an app without `@Validation()` accepts an empty body with `200`.
  When an option has no effect, check the module is activated before anything else.
- There is no third way. A `define*` fragment on its own (an exported `defineMiddleware`, a blueprint
  object nobody lists) registers nothing, and writing a module's blueprint into the Blueprint from a
  configuration class is not an activation path.
- A decorator carries options (`@Auth({ secret })`); a blueprint is configured afterwards under its
  own `stone.<module>` keys. Both end as the same keys.

## Configuration that moves per event

`@Configuration({ live: true })` is applied again **for every event**, the one exception to
"assembled once". It costs work on each request; keep it for values that really move (a flag service,
a per-tenant overlay).

```ts recipe=config-live
import { Configuration, IBlueprint, StoneApp } from '@stone-js/core'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { EventHandler, Get, Routing } from '@stone-js/router'

@NodeHttp()
@Routing()
@StoneApp({ name: 'live' })
export class Application {}

let runs = 0 // only counts how often the live configuration runs, it carries no request data

@Configuration({ live: true })
export class FlagsConfiguration {
  configure (blueprint: IBlueprint): void {
    blueprint.set('stone.tasks.flagsRead', ++runs)
  }
}

@EventHandler('/flags')
export class FlagsController {
  private readonly config: IBlueprint

  constructor ({ config }: { config: IBlueprint }) {
    this.config = config
  }

  @Get('/')
  read () { return { read: this.config.get('stone.tasks.flagsRead') } }
}
```

## When the Blueprint may be written

- **Before the first event only**: in `@StoneApp` options, decorators and configuration classes
  (`configure` and `afterConfigure`), or from a `live` configuration.
- **Never from a handler, a service or a middleware.** The Blueprint is shared by every event of the
  process, so a write made while handling one event is not a per-event write: it reaches the events
  that follow, which breaks the rule that nothing survives an event (see the `stone` skill). A value
  that depends on the request lives on the event (`event.setMetadataValue`), not on the Blueprint.
- In a test, force a value with `createTestApp({ blueprint: { stone: { ... } } })`; it is applied after
  the app's own modules (see `stone-js-testing`).

## Lazy is the default

Loading on demand is the default everywhere it exists, and turning it off is an explicit decision:

- Views are cut into per-route chunks (`stone.builder.lazy` is `true` unless `lazy: false` is set in
  `stone.config.mjs`).
- A module's optional driver (a Redis client, a cloud SDK) is imported only when it is used, and
  throws `requires "<package>". Install it` when it is missing.
- Translations load per locale (see the `stone-js-i18n` skill).
