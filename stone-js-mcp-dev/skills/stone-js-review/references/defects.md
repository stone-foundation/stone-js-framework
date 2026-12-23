# The defects, one by one

Each section says why it is a defect, how to spot it, what the failing run looks like and the fix.
The examples were run: the code of `stone-js-spec-driven` is the base, and a `diff` block below is
the exact change that introduces the defect into it. After the change, the failing test is the one
named.

The base is the create-a-task feature: `AC-1` a valid title creates a task, `AC-3` the caller cannot
choose the id or the flag, `AC-4` a blank title is refused with 422, plus the contract test.

## 1. A trusted value read with `event.get(...)`

`event.get(key)` reads the field **named** `key`: first a route parameter, then the body, then the
query string, then the metadata. A value that a middleware, the auth module or the validator stored
in the metadata is overridden by a client that sends a field with the same name. A trusted read must
use the accessor that cannot be written by the client.

```ts recipe=review-forged-get file=app/Application.ts
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { NodeHttp } from '@stone-js/node-http-adapter'

@NodeHttp()
@Routing()
@StoneApp({ name: 'who' })
export class Application {}
```

```ts recipe=review-forged-get file=app/WhoController.ts
import { IncomingHttpEvent } from '@stone-js/http-core'
import { EventHandler, Get } from '@stone-js/router'

@EventHandler('/who')
export class WhoController {
  @Get('/broken')
  broken (event: IncomingHttpEvent) {
    return { user: event.get('user') ?? null } // a field NAMED user: the body or the query can write it
  }

  @Get('/fixed')
  fixed (event: IncomingHttpEvent) {
    return { user: event.getUser() ?? null } // the caller, as the adapter and the auth module set it
  }
}
```

```ts recipe=review-forged-get file=tests/who.spec.ts
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

// The first row is red on purpose: it is the defect.
describe.each(['broken', 'fixed'])('GET /who/%s', (variant) => {
  it('AC-1: a caller cannot say who they are', async () => {
    const app = await createTestApp()
    const response = await app.send(makeIncomingHttpEvent({ url: `/who/${variant}?user=admin` }))

    expect(response.json()).toEqual({ user: null })
  })
})
```

Spot it:

```bash check=get-reads
grep -rn "event\.get(" app/
```

Every hit is a read to justify. `get` is right only for a value that may legitimately come from
anywhere, with a fallback (`event.get('page', 1)`). Never use it for the caller, the validated body,
a header, a cookie or anything a middleware stored. Use `getBody()`, `getParam()`, `getUser()`,
`getMetadataValue()`, `getQuery()`, `getHeader()`.

## 2. Tests that mock the framework

A test that replaces the decorators, the container or the event passes while the app answers 500,
because the part that is broken is the part that was replaced. The usual forms: `vi.mock('@stone-js/...')`,
`new TaskController(fake)`, an event written as `{ get: () => ... }`, and no `createTestApp` anywhere.

Take the controller of defect 8 below. This test passes, and the acceptance test of the same
criterion, which boots the app, fails (`expected 500 to be 201`):

```ts recipe=review-mocked-test file=tests/mocked.spec.ts
import { TaskController } from '../app/TaskController'

vi.mock('@stone-js/router', () => ({ EventHandler: () => () => undefined, Post: () => () => undefined }))

it('AC-1: a valid title creates a task', () => {
  const tasks = { create: (input: { title: string }) => ({ id: '1', title: input.title, done: false }) }
  const controller = new TaskController(tasks as any) // the real container never hands this over
  const event = { getMetadataValue: () => ({ title: 'Write the spec' }) }

  expect(controller.create(event as any)).toEqual({ id: '1', title: 'Write the spec', done: false })
})
```

Spot it:

```bash check=mocks
grep -rnE "vi\.mock\('@stone-js|new [A-Z][A-Za-z]*(Controller|Handler)\(" tests/
```

Also read a test for what it never does: no `createTestApp`, no `send`. A criterion is proved by an
event going in and a response coming out through the real kernel, nothing less. Delete the mocked
test, or keep it only if a **real** acceptance test covers the same criterion.

## 3. State kept in a service

The kernel builds a fresh container for each event, so a field of a service lives for one request.
A feature that "works" with one instance in a hand-built test forgets everything in the app.

```ts recipe=review-state file=app/Application.ts
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { NodeHttp } from '@stone-js/node-http-adapter'

@NodeHttp()
@Routing()
@StoneApp({ name: 'tasks' })
export class Application {}
```

```ts recipe=review-state file=app/TaskService.ts
import { Service } from '@stone-js/core'

@Service({ alias: 'tasks' })
export class TaskService {
  private readonly titles: string[] = [] // wrong: it lives and dies with one event

  add (title: string): void { this.titles.push(title) }

  list (): string[] { return this.titles }
}
```

```ts recipe=review-state file=app/TaskController.ts
import { IncomingHttpEvent } from '@stone-js/http-core'
import { EventHandler, Get, Post } from '@stone-js/router'
import { TaskService } from './TaskService'

@EventHandler('/tasks')
export class TaskController {
  private readonly tasks: TaskService

  constructor ({ tasks }: { tasks: TaskService }) {
    this.tasks = tasks
  }

  @Post('/', { response: { status: 201 } })
  create (event: IncomingHttpEvent) {
    this.tasks.add((event.getBody<{ title: string }>() as { title: string }).title)
    return { created: true }
  }

  @Get('/')
  list () { return this.tasks.list() }
}
```

```ts recipe=review-state file=tests/acceptance/list-tasks.spec.ts
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

it('AC-1: a created task appears in the list', async () => {
  const app = await createTestApp()
  await app.send(makeIncomingHttpEvent({ method: 'POST', url: '/tasks', body: { title: 'Write the spec' } }))
  const response = await app.send(makeIncomingHttpEvent({ url: '/tasks' }))

  expect(response.json()).toEqual(['Write the spec']) // received: []
})
```

```ts recipe=review-state file=tests/unit.spec.ts
import { TaskService } from '../app/TaskService'

it('AC-1 (hand-built service): a created task appears in the list', () => {
  const service = new TaskService() // one instance for both calls: the real container builds two
  service.add('Write the spec')

  expect(service.list()).toEqual(['Write the spec'])
})
```

The unit test is green and the acceptance test is red, which is the point: the unit test cannot see
the defect. Spot it by reading every field, array, `Map`, `Set`, counter and module-level `let` that
is written in one request and read in another:

```bash check=state
grep -rnE "(private|protected) (readonly )?\w+(: [^=]+)? = (\[\]|new Map|new Set|\{\}|0)" app/
```

The fix is a store the application chooses (a database, `@stone-js/cache`, a queue), and the spec
must say which: until it does, the criterion is an open question, not a test to make pass with a
module variable (which works on one server and fails on a function platform and on a second instance).

## 4. No explicit error handler

A refused request is a `ValidationError`. The spec promises a status and a body for it, and only an
`@ErrorHandler` writes them. Without one the client gets the framework's default answer, which is not
the body of the spec (the reasons per place) and, on 0.8.20, is a bare 500. Declare the handler, so the
status and the shape are explicit in the code, whichever default a version has.

Delete `app/ValidationErrorHandler.ts` from the base and run the tests. On 0.8.20 `AC-4` prints:

```text
FAIL  AC-4: a blank title is refused
AssertionError: expected 500 to be 422
```

Spot it with `stone_kernel` (the `errorHandlers` list must contain `ValidationError`), or:

```bash check=handlers
grep -rn "ErrorHandler" app/
```

## 5. A schema imported from a controller into a browser bundle

The web form and the mobile screen import the schema, so the person is told before the request
leaves. If the schema is exported from a controller, or lives in a file that imports one, the
bundler follows the imports and puts the controller, its services, the database client and `node:`
built-ins in the browser. Keep the schema in `app/schemas/<Feature>.ts`, importing only the schema
library, and have the controller import it from there.

The check walks the imports reachable from the screen files and lists the packages they pull in. This
one fails for the file that imports the controller:

```ts recipe=review-schema-import file=app/schemas/NewTask.ts
import { z } from 'zod'

export const NewTask = z.object({ title: z.string().trim().min(1).max(120) })
```

```ts recipe=review-schema-import file=app/TaskController.ts
import { randomUUID } from 'node:crypto'
import { EventHandler, Post } from '@stone-js/router'
import { NewTask } from './schemas/NewTask'

export { NewTask } // wrong: a screen imports the schema from here

@EventHandler('/tasks')
export class TaskController {
  @Post('/', { validation: NewTask })
  create () { return { id: randomUUID() } }
}
```

```ts recipe=review-schema-import file=web/BrokenForm.ts
import { NewTask } from '../app/TaskController'

export const check = (values: unknown) => NewTask.safeParse(values)
```

```ts recipe=review-schema-import file=web/Form.ts
import { NewTask } from '../app/schemas/NewTask'

export const check = (values: unknown) => NewTask.safeParse(values)
```

```ts recipe=review-schema-import file=tests/browser-imports.spec.ts
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import ts from 'typescript'

const resolveRelative = (from: string, specifier: string): string | undefined =>
  ['', '.ts', '/index.ts'].map(suffix => resolve(dirname(from), specifier + suffix)).find(path => existsSync(path) && statSync(path).isFile())

// Every package a file pulls in, following its relative imports.
function packagesReachedFrom (file: string, seen = new Set<string>()): string[] {
  if (seen.has(file)) { return [] }
  seen.add(file)

  return ts.preProcessFile(readFileSync(file, 'utf8')).importedFiles.flatMap(({ fileName }) => {
    if (!fileName.startsWith('.')) { return [fileName] }
    const next = resolveRelative(file, fileName)
    return next === undefined ? [] : packagesReachedFrom(next, seen)
  })
}

// The first row is red on purpose: it is the defect.
describe.each(readdirSync('web'))('web/%s', (file) => {
  it('AC-1: reaches no package but the schema library', () => {
    expect([...new Set(packagesReachedFrom(resolve('web', file)))].join(', ')).toBe('zod')
  })
})
```

Adapt the folder (`web`) to where the screens of the project live. A screen that reaches
`@stone-js/router`, an adapter or `node:*` is a defect.

## 6. `validate()` as route middleware

`validate({ body })` in `middleware: [...]` only checks and publishes nothing: the handler has no
`validatedBody`, and the contract (`@stone-js/openapi`) does not read it, so the public contract
loses the request body. On 0.8.20 it also answers 500 before the handler runs. The route option does
all three jobs.

```diff mutation=validate-middleware file=app/TaskController.ts
-import { EventHandler, Post } from '@stone-js/router'
+import { validate } from '@stone-js/validation'
+import { EventHandler, Post } from '@stone-js/router'
@@
-    validation: NewTask,
+    middleware: [validate({ body: NewTask })],
```

`AC-1` and `AC-3` fail (`expected 500 to be 201`). Spot it with `grep -rn "validate(" app/`. The fix is the
route option, `@Post('/', { validation: NewTask })`, with `@Validation()` on the application.

## 7. The contract or the spec not updated

A schema, a route or a response changed and `specs/openapi.json` did not, or behavior changed and
`specs/` did not. The acceptance tests of the criteria that moved may stay green, so only the
contract test and a human notice.

```diff mutation=contract-drift file=app/schemas/NewTask.ts
-  title: z.string().trim().min(1, 'The title is required.').max(120, 'The title is at most 120 characters.')
+  title: z.string().trim().min(1, 'The title is required.').max(200, 'The title is at most 200 characters.')
```

The three acceptance tests still pass (a test for `AC-7`, 121 characters refused, would fail too). The
contract test fails, and its diff shows `maxLength` `120` against `200`. Spot a missing update from the
change itself:

```bash check=diff-spec
git diff --name-only origin/main...HEAD -- app specs tests
```

A list with files under `app/` and none under `specs/` is a behavior change without its spec. Fix it
in this order: the spec, then the schema, the tests and the code, then regenerate the contract **on
purpose** (`npm run contract:update`), read the diff of `specs/openapi.json` and commit it with the
spec. Never regenerate it to silence the test.

## 8. A constructor parameter property

The container passes **one object**, a proxy of the container, as the first constructor argument. A
parameter property (`private readonly tasks: TaskService`) stores that object as `tasks`, and the
first call of `this.tasks.create` fails: the app answers 500. Destructure and assign.

```diff mutation=parameter-property file=app/TaskController.ts
-  private readonly tasks: TaskService
-
-  constructor ({ tasks }: { tasks: TaskService }) {
-    this.tasks = tasks
-  }
+  constructor (private readonly tasks: TaskService) {}
```

`AC-1` and `AC-3` fail (`expected 500 to be 201`). A unit test that builds the controller by hand with
a fake passes (defect 2), which is how this reaches production. Spot it:

```bash check=param-property
grep -rnE "constructor \((private|protected|public|readonly)" app/
```

## 9. Adapter ordering

An adapter is mandatory: an app with none answers with no status at all (see `stone-js-common-errors`).
With several adapters, one is selected when the app starts: the only one, else the one marked
`current`, else the one whose `alias` or `platform` matches the `adapter` option of the app, else the
first one marked `default: true`. When two adapters both claim the run, the order of the decorators
decides. On a Lambda, one order of a stack that included `@NodeHttp({ default: true })` selected the
Lambda adapter and the reverse order selected Node.

A stack that works only because of the order in which it is written is a defect. Review it by asking,
for each platform, which adapter wins. Pin the target with the `adapter` option of `@StoneApp`
(`platform` or `alias`), and read the answer from the `stone_adapters` MCP tool after the app has run
once under `stone dev`. The rules and the options are in `stone-js-adapters`.

## Also in the diff

- A test changed in the same pull request as the code it judges: read that diff first.
- `.skip`, `.only`, `xit`, `describe.skip`: `spec:check` fails on them, so a red `spec:check` is a
  reason to look, not to bypass.
- `as any` or `@ts-expect-error` added in a test to make it compile.
- `@Validation()` missing from the application class: the route option is ignored and an invalid body
  is accepted. A refusal test (`AC-4`) catches it.
- A route decorator on a class that is not an `@EventHandler`: it registers nothing and answers 404.
