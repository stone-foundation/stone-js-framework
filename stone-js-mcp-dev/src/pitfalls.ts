import { Pitfall } from './declarations'

/*
 * What goes wrong when a model writes Stone.js from memory, and the right thing to do, one entry each.
 *
 * This is the single source of the list. Three readers draw on it and nothing else: the context file
 * `stone mcp --init` writes, the `stone_best_practices` tool, and the `Pitfalls` section of the brief.
 * The core skill points to it instead of repeating it, so the readers cannot drift apart.
 *
 * Every entry is a claim about the code, so it earns its place the way a fix does:
 *  - `evidence` names the source or the test that proves it, and a test fails when a path stops existing;
 *  - the rules that can be shown on a running application are run on one, on the real kernel
 *    (`tests/pitfalls/true.spec.ts`), and the others are listed there as proven by their source.
 *
 * Keep it short: at most 15 entries, the likeliest first, `never` and `always` one line each. Text that
 * says what a release does must hold for the published one, so nothing here describes a change that is
 * only in review.
 */
export const pitfalls: Pitfall[] = [
  {
    id: 'request-data',
    never: 'Read the request with `event.get(key)` as if it were the request: `event.get(\'body\')`, `event.get(\'params\').id` and `event.get(\'authorization\')` look for a field NAMED that way.',
    always: 'Ask for what you mean: `getBody()`, `getParam(\'id\')`, `getHeader(\'authorization\')`, `getCookie(\'sid\')`, `getUser()` and the `query` property.',
    why: '`get(key)` returns one field called `key`, looked up in the route params, then the body, then the query, then the metadata. It never reads headers or cookies, and the body and the query belong to the caller, so it is the wrong tool for anything you trust.',
    evidence: ['stone-js-http-core/src/IncomingHttpEvent.ts', 'stone-js-http-core/tests/IncomingHttpEvent.spec.ts', 'stone-js-http-core/tests/security.spec.ts']
  },
  {
    id: 'routes',
    never: 'Put `@Get` or `@Post` on the `@StoneApp` class, or on any class that has no `@Controller()` or `@EventHandler()`: the route is never registered and answers 404.',
    always: 'Declare routes on an exported class decorated with `@Controller(\'/prefix\')` or `@EventHandler()`, and keep `@StoneApp` for the manifest of the application.',
    why: 'The class decorator is what turns the method decorators into a route group on the blueprint. Without it the router has nothing to match, and no error names the cause.',
    evidence: ['stone-js-router/src/decorators/EventHandler.ts', 'stone-js-router/src/decorators/Controller.ts', 'stone-js-router/src/middleware/BlueprintMiddleware.ts']
  },
  {
    id: 'injection',
    never: 'Inject by type: `constructor (private readonly tasks: TaskService)`, an `@Inject()` decorator (Stone.js has none), or a destructured name that no service was registered under.',
    always: 'Register the service with an alias and destructure that alias in the constructor: `@Service({ alias: \'tasks\' })`, then `constructor ({ tasks })`.',
    why: 'The container hands itself, a Proxy, to the constructor as its first argument. A parameter property keeps the container and fails at its first use with a `ContainerError`, and a name resolves only when a service was registered under it: `@Service()` with no alias registers no name.',
    evidence: ['stone-js-service-container/src/Container.ts', 'stone-js-starters/standard-service-declarative/app/services/WelcomeService.ts', 'stone-js-starters/standard-service-declarative/app/handlers/WelcomeEventHandler.ts']
  },
  {
    id: 'imports',
    never: 'Invent a package or an import path, or import a name from a package that does not export it, such as `Controller` or `Get` from `@stone-js/core`.',
    always: 'Import `StoneApp`, `Service` and `Hook` from `@stone-js/core`; `Routing`, `Controller`, `EventHandler`, `Get` and `Post` from `@stone-js/router`; `NodeHttp` from `@stone-js/node-http-adapter`; `IncomingHttpEvent` and `JsonHttpResponse` from `@stone-js/http-core`; `createTestApp` from `@stone-js/testing`.',
    why: 'Each name has one home and the list of `@stone-js/*` packages is finite. Call `stone_modules` before you import from a package you have not seen in this project.',
    evidence: ['api/core.api.txt', 'api/router.api.txt', 'api/node-http-adapter.api.txt', 'api/http-core.api.txt', 'api/testing.api.txt']
  },
  {
    id: 'reflect-metadata',
    never: 'Import `reflect-metadata`, enable `emitDecoratorMetadata`, or read what a decorator declared with `Reflect.getMetadata`.',
    always: 'Use the Stone.js decorators as they are: they follow the TC39 2023-11 proposal and keep what they declare on `Class[Symbol.metadata]`, with no extra setup.',
    why: 'Nothing in the framework reads `reflect-metadata`, so importing it changes nothing and `Reflect.getMetadata` finds nothing. The real metadata sits under a symbol key, which `JSON.stringify` hides.',
    evidence: ['stone-js-core/src/decorators/Metadata.ts', 'stone-js-core/tests/decorators/Metadata.spec.ts']
  },
  {
    id: 'test-runner',
    never: 'Run the tests of a project with bare `vitest`, or delete `experimentalDecorators: true` from `tsconfig.json` to cure a decorator error.',
    always: 'Run `npx stone test` (add `--coverage`). A runner you configure yourself must give esbuild `experimentalDecorators: false`: pass `decoratorSemantics` from `@stone-js/testing/vitest` as its `esbuild` option.',
    why: 'In a project with a tsconfig.json the flag is a typing setting: the published decorator signatures are legacy-shaped, so `tsc` refuses method decorators without it. esbuild reads the same flag and then emits legacy decorators, which Stone.js rejects with a `SetupError`. `stone test` sets the right semantics for you.',
    evidence: ['stone-js-cli/src/commands/TestCommand.ts', 'stone-js-testing/src/vitest.ts', 'stone-js-testing/tests/vitest.spec.ts', 'stone-js-core/tests/decorators/Metadata.spec.ts', 'stone-js-starters/standard-service-declarative/tsconfig.json']
  },
  {
    id: 'adapter',
    never: 'Leave the application without an adapter, or start it by hand with `http.createServer(...)` or `listen()`.',
    always: 'Add an adapter decorator to the application class (`@NodeHttp()` for a server, `@NodeConsole()` for commands) and install its package; `npx stone dev` runs the application and `npx stone build` builds it.',
    why: 'An application with no adapter stops at start with an `IntegrationError` ("No adapter resolver provided"). The adapter is how a platform reaches the domain, so there is no server for you to write.',
    evidence: ['stone-js-core/src/StoneFactory.ts', 'stone-js-core/tests/StoneFactory.spec.ts']
  },
  {
    id: 'wiring',
    never: 'Write a registry or a `main.ts` that lists your handlers and services, leave a decorated class unexported, or edit `.stone/`.',
    always: 'Put each decorated class or `define*` module in a file under `app/` and export it: the build and `createTestApp` boot every export of those files.',
    why: 'Discovery imports the files of `app/` and collects their exports, so a class that is not exported is never registered, and nothing says so. `.stone/` is the build directory the CLI generates, so an edit made there does not last.',
    evidence: ['stone-js-testing/src/discoverModules.ts', 'stone-js-testing/tests/discoverModules.spec.ts', 'stone-js-cli/src/plugins/RunStonePluginsMiddleware.ts']
  },
  {
    id: 'tests',
    never: 'Prove a route by calling a handler method yourself, or by mocking the framework\'s decorators.',
    always: 'Boot the real application with `createTestApp()`, send `makeIncomingHttpEvent({ method, url, body })` through `app.send(...)`, and assert the status, the body and the headers.',
    why: 'A handler called by hand passes while the application answers 500, and so does a mocked decorator. `createTestApp` runs the same kernel production runs, so what it answers is what a caller would get.',
    evidence: ['stone-js-testing/src/createTestApp.ts', 'stone-js-starters/standard-service-declarative/tests/Application.spec.ts']
  },
  {
    id: 'response',
    never: 'Answer with `res.status(201).json(...)`, or return an object like `{ statusCode: 201, body }`.',
    always: 'Return the value and declare the status: `@JsonHttpResponse(201)` on the method, or return `jsonHttpResponse(value, 201)`.',
    why: 'A bare value answers 200. An object that has a `statusCode` is read as response options, so its `body` is lost and the answer is an empty 201.',
    evidence: ['stone-js-core/src/Kernel.ts', 'stone-js-http-core/src/HttpResponse.ts']
  },
  {
    id: 'state',
    never: 'Keep application state in a module variable, a singleton or the container and expect the next request to see it.',
    always: 'Put what must outlive an event in a store or driver you choose: a database, Redis, a cache or a queue driver.',
    why: 'The container is rebuilt for every event and the framework keeps nothing between events. A module variable lives only as long as one process, which on serverless is one warm container, so it is neither shared nor reliable. A memory driver is per process for the same reason.',
    evidence: ['stone-js-core/src/resolvers.ts', 'stone-js-mcp-dev/tests/knowledge.spec.ts']
  },
  {
    id: 'validation-option',
    never: 'Declare the validation of a route with a `validate` option, which nothing reads.',
    always: 'Use the `validation` option: `@Post(\'/tasks\', { validation: CreateTask })` validates the body, and `{ validation: { body, query, params } }` validates several sources.',
    why: '`@stone-js/validation` reads the route option named `validation`. A route keeps any other option and ignores it, so the route accepts anything and no error says so.',
    evidence: ['stone-js-validation/src/middleware/ValidateRouteMiddleware.ts', 'stone-js-validation/src/sources.ts']
  },
  {
    id: 'validated-value',
    never: 'Read what a route validated with `event.get(\'validatedBody\')`, or fall back to `getBody()`.',
    always: 'Read it with `event.getMetadataValue(\'validatedBody\')`; `validatedQuery` and `validatedParams` work the same way.',
    why: 'The middleware stores what the schema produced in the event metadata. `getBody()` is the raw body, before coercion and stripping, and `get(key)` is a lookup in the request that only falls back to the metadata. `getMetadataValue` reads exactly where the value was stored.',
    evidence: ['stone-js-validation/src/middleware/ValidateRouteMiddleware.ts', 'stone-js-validation/src/sources.ts', 'stone-js-http-core/src/IncomingHttpEvent.ts']
  },
  {
    id: 'config-bucket',
    never: 'Replace a whole configuration bucket: `blueprint.set(\'stone.i18n\', { locale: \'fr\' })` drops every other key under `stone.i18n`.',
    always: 'Set one dotted key at a time: `blueprint.set(\'stone.i18n.locale\', \'fr\')`.',
    why: 'A key and an object replace the bucket, including what the build and the other modules put there, and nothing fails: translations, for one, then answer their own keys.',
    evidence: ['stone-js-config/src/Config.ts', 'stone-js-config/tests/Config.spec.ts']
  },
  {
    id: 'function-form',
    never: 'Expect the container in a function-form handler, as in `(event, container) => ...`.',
    always: 'When a handler needs a service, use a class (`constructor ({ tasks })`) or a factory (`({ tasks }) => (event) => ...`).',
    why: 'A function handler is called with the event alone. A factory receives the container and returns the function, and a class receives it in its constructor.',
    evidence: ['stone-js-router/src/dispatchers/CallableDispatcher.ts', 'stone-js-router/tests/dispatchers/CallableDispatcher.spec.ts']
  }
]

/**
 * Write pitfalls as Markdown: one list item each, with the line to avoid, the line to write and the reason.
 *
 * The context file `stone mcp --init` writes, the `stone_best_practices` tool and the brief all call this,
 * so the three say the same thing in the same words.
 *
 * @param entries - The pitfalls to write (defaults to the whole list).
 * @returns The lines, without a heading.
 */
export function renderPitfalls (entries: Pitfall[] = pitfalls): string[] {
  return entries.flatMap((entry) => [
    `- **Never:** ${entry.never}`,
    `  **Always:** ${entry.always}`,
    `  Why: ${entry.why}`
  ])
}
