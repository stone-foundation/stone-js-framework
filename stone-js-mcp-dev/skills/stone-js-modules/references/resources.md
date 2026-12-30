# Resources (`@stone-js/resources`)

What an endpoint exposes is a schema, not whatever the model holds: a field the schema does not describe
cannot leave, a field it describes must be present. A route declares its resource (`@Returns`), the module
shapes the handler's return value (an item or a list), and the same declaration feeds `@stone-js/openapi`.
A resource is a class (`extends Resource`, usually `@ApiResource`) or a `defineResource({ schema })` value.

## Activate

Decorator form. `@ApiResource` on a resource class enables the module by itself; `@Resources` sets its options
(`@StoneApp` on the last line of the stack):

```ts
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { Resources } from '@stone-js/resources'

@Resources({ onViolation: 'throw', envelope: { payload: 'data' } })
@Routing()
@StoneApp({ name: 'tasks' })
export class Application {}
```

Blueprint form, same module, same `stone.resources` keys (JavaScript). The route option `resource` names a registered resource, or is the resource itself:

```js
import { z } from 'zod'
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { defineRoute, routerBlueprint } from '@stone-js/router'
import { defineResource, resourcesBlueprint } from '@stone-js/resources'

const TaskResource = defineResource({ schema: z.object({ id: z.number(), title: z.string() }) })

export const BlueprintApplication = defineStoneApp({ name: 'tasks' }, [routerBlueprint, resourcesBlueprint])

export const ResourcesConfig = defineConfig((blueprint) => blueprint.set('stone.resources.registry', { task: TaskResource }))

export const Tasks = defineRoute(() => [{ id: 1, title: 'Write', secret: 'x' }], { path: '/tasks', method: 'GET', resource: 'task' })
```

## Example

```ts
import { z } from 'zod'
import { StoneApp } from '@stone-js/core'
import { EventHandler, Get, Routing } from '@stone-js/router'
import { ApiResource, Resource, Resources, Returns, defineResource } from '@stone-js/resources'

// Value form. `fragments` are named subsets a caller picks with `?view=summary`.
const TaskResource = defineResource({
  schema: z.object({ id: z.number(), title: z.string(), createdAt: z.string() }),
  fragments: { summary: z.object({ id: z.number(), title: z.string() }) }
})

// Class form. The schema may depend on the request context: `?include=email` adds a field.
@ApiResource('member')
export class MemberResource extends Resource {
  schema (context: { include?: string[] }) {
    return z.object({ id: z.number(), name: z.string(), ...(context.include?.includes('email') === true ? { email: z.string() } : {}) })
  }
}

@Resources()
@Routing()
@StoneApp({ name: 'tasks' })
export class Application {}

@EventHandler('/tasks')
export class TaskController {
  // The handler returns whole models. The secret never leaves: the schema does not describe it.
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/')
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Returns(TaskResource)
  list () { return [{ id: 1, title: 'Write', createdAt: '2026-01-01', secret: 'x' }] }

  // A resource registered with `@ApiResource('member')` is named by its alias.
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Get('/member')
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Returns('member')
  member () { return { id: 7, name: 'Ada', email: 'ada@example.test', passwordHash: 'x' } }
}
```

- Caller controls, by query string (names configurable under `stone.resources.params`): `?fields=id,title` (sparse fieldset), `?include=email` (read by the schema), `?view=summary` (a fragment).
- Both a list and a single object are accepted; a handler may return a response object (`jsonHttpResponse(...)`): its content is shaped.
- A class resource gets services like any class (destructure the first constructor parameter); `@ApiResource('name')` is what lets `@Returns('name')` find it, and it enables the module.
- Outside a route: `await TaskResource.item(model)`, `.collection(models)`, `.response(models, {}, meta)` (`{ data, meta }`).
- With `@stone-js/openapi` the resource is documented as the success response (needs a synchronous `schema()`).

## Keys

| Key (`stone.resources.*`) | Default | Meaning |
|---|---|---|
| `registry` | `{}` | Name -> resource, for `@Returns('name')` and the route option `resource: 'name'`. `@ApiResource` adds itself. |
| `onViolation` | `'throw'` | When data does not match the schema: `'throw'` (`ResourceContractError`, nothing is sent) or `'warn'` (logs, sends the data as is). |
| `envelope` | none | `{ payload: 'data' }`: the handler returns `{ data, meta }`; only `data` is shaped, the rest is kept. |
| `params` | `{ fields: 'fields', include: 'include', fragment: 'view' }` | Query parameter names. |

## Pitfalls

- **Symptom:** a field the model has is not in the response.
  **Cause:** the schema does not describe it (by design: that is how a hash or an internal flag cannot leak).
  **Fix:** add it to the schema.
- **Symptom:** `500`, and the log holds `ResourceContractError:  produced data that does not match the contract it publishes: title: Invalid input: expected string, received undefined.`
  **Cause:** the data lacks a field the schema requires; the response is not sent. (A `defineResource` value has no class name, hence the blank before "produced".)
  **Fix:** fix the data, mark the field optional, or `onViolation: 'warn'` to send it and log it.
- **Symptom:** `500` with `The route declares `resource: 'nope'`, but no resource is registered under that name.`
  **Cause:** `@Returns('nope')` names a resource missing from `registry`.
  **Fix:** register it (`@ApiResource('nope')` on its class, or `stone.resources.registry`), or pass the resource itself to `@Returns`.
- **Symptom:** a handler returning `{ data: [...], meta }` fails the contract.
  **Cause:** without `envelope` the whole object is validated as ONE item.
  **Fix:** `envelope: { payload: 'data' }`.
- **Symptom:** `?fields=name,email` answers only `name`.
  **Cause:** `fields` keeps keys of the already shaped output, and `email` is in the schema only when `?include=email` is sent.
  **Fix:** send both (`?include=email&fields=name,email`), or make the field unconditional.
