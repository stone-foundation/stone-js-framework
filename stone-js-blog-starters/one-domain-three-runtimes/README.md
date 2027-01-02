# One domain, three runtimes

A Stone.js starter that shows **one task API, with a controller and a manifest that name no platform, running unchanged as a Node server, as an AWS Lambda function and as a Web-standard fetch handler**: the recipe from
[One domain, three runtimes](https://stonejs.dev/blog/one-domain-three-runtimes).

The domain is a few plain functions. The controller between an HTTP event and the domain imports the router and the HTTP event type, never a Node request, a Lambda event or a Web `Request`. Which runtime the app is decided by the adapters the manifest lists and nothing else, and the tests send each runtime the event its platform really sends.

It covers the **server-side contexts** only: Node, Lambda and fetch. There is no browser and no mobile context here (see "What this does not do").

## The idea

```ts
// app/Application.ts: the manifest lists the runtimes
@Routing()
@NodeHttp() // a Node server
@AwsLambdaHttp() // an AWS Lambda function (API Gateway, Function URL, ALB)
@Fetch() // a Web-standard fetch handler, for the edge
@StoneApp({ name: 'tasks' })
export class Application {}
```

```ts
// app/TaskController.ts: no platform type anywhere
@EventHandler('/tasks')
export class TaskController {
  @Get('/:id')
  show (event: IncomingHttpEvent): TaskStatus {
    return taskStatus(event.getParam<string>('id', ''))
  }

  @Post('/')
  @JsonHttpResponse(201)
  create (event: IncomingHttpEvent): Task { /* reads the title, calls createTask() */ }
}
```

The adapters stack: declaring three does not start three servers. Stone.js selects exactly one, once, when the app boots, in this order:

1. If only one adapter is declared, it runs.
2. Otherwise the adapter marked `current: true`.
3. Otherwise the adapter whose alias or platform `stone.adapter` names. A build entry sets it, and so does the edge entry.
4. Otherwise the adapter marked `default: true`.

The adapters carry their own defaults, so none of this is written here. The Node adapter becomes the default when no other adapter claims it. The Lambda adapter claims it when `AWS_LAMBDA_FUNCTION_NAME` is set, which Lambda does for every function. The Fetch adapter claims nothing: `edge.ts` selects it. Leave `default` off in the manifest: two adapters marked default make the first in the list win, and that list follows decorator order.

An adapter is mandatory. With none declared, the app does not boot.

| File | What it is |
|---|---|
| `app/domain/task.ts` | The domain: `createTask()`, `idFromTitle()`, `taskStatus()`. Plain functions, no imports. |
| `app/TaskController.ts` | `GET /tasks/:id` and `POST /tasks` (answers `201`). Turns the domain's refusal of a blank title into a `400`. |
| `app/Application.ts` | The manifest: `@Routing()`, the three adapters, `@StoneApp()`. |
| `edge.ts` | The edge entry, the one file that exists for a single runtime: `serveCloudflare({ modules })`. |
| `tsconfig.edge.json` | `tsconfig.json` with `experimentalDecorators` off, for bundling the edge entry (see "The edge entry"). |
| `scripts/invoke.mjs` | Calls the built file as Lambda does, or the edge bundle as a fetch host does, without the platform. |
| `tests/` | One suite for the domain, one for each context, one for the article's snippet. |

## Run it

```bash
npm install
```

### Node

```bash
npm run dev                 # http://localhost:8080 (PORT=3000 npm run dev for another port)
```

```bash
curl -i localhost:8080/tasks/42
# 200  {"id":"42","done":false}

curl -i -X POST localhost:8080/tasks -H 'content-type: application/json' -d '{"title":"Write the docs"}'
# 201  {"id":"write-the-docs","title":"Write the docs","done":false}

curl -i -X POST localhost:8080/tasks -H 'accept: application/json' -H 'content-type: application/json' -d '{"title":"  "}'
# 400  {"error":"Bad Request"}
```

The built file is the same application in one file, `dist/server.mjs`. On a machine it starts the server, and `PORT` and `HOST` are honoured:

```bash
npm run build
PORT=3000 node dist/server.mjs      # or: PORT=3000 npm run preview
```

### AWS Lambda

The file you just built is the Lambda function. Upload `dist/server.mjs` and set the function's handler to its export, `server.stone`. On Lambda, `AWS_LAMBDA_FUNCTION_NAME` is set, the Lambda adapter is selected and `stone` is the handler. Nothing is rebuilt for it.

To call it without AWS, the script loads the same file the way Lambda does (it sets `AWS_LAMBDA_FUNCTION_NAME`) and calls `stone` with an API Gateway HTTP API event:

```bash
npm run build
node scripts/invoke.mjs lambda GET /tasks/42
# 200 application/json; charset=utf-8
# {"id":"42","done":false}

node scripts/invoke.mjs lambda POST /tasks '{"title":"Write the docs"}'
# 201 application/json; charset=utf-8
# {"id":"write-the-docs","title":"Write the docs","done":false}
```

### Fetch, for the edge

A fetch host calls into your module with a Web `Request`, so the edge has its own short entry, `edge.ts`. `serveCloudflare` returns a module with a `fetch` method and selects the Fetch adapter whatever else the manifest stacks. `@stone-js/edge-adapter` has one helper per host: `serveVercel`, `serveNetlify`, `serveBun`, `serveDeno` and `serveFetch` for any other fetch host.

```bash
npm run build:edge          # dist/edge.mjs: edge.ts and app/ bundled, the framework stays in node_modules
node scripts/invoke.mjs fetch GET /tasks/42
# 200 application/json; charset=utf-8
# {"id":"42","done":false}

node scripts/invoke.mjs fetch POST /tasks '{"title":"Write the docs"}'
# 201 application/json; charset=utf-8
# {"id":"write-the-docs","title":"Write the docs","done":false}
```

`dist/edge.mjs` is a local check that the entry bundles and answers. It is not what you deploy: you give `edge.ts` to your host's own tooling (see "The edge entry").

## Test

```bash
npm test
```

| File | What it proves |
|---|---|
| `tests/domain.spec.ts` | The domain alone, with plain strings and plain objects: no kernel, no event, nothing booted. The only place the rules of a task are tested. |
| `tests/contexts.spec.ts` | Each context, with the event it really receives, answers the same operations the same way. |
| `tests/runtimes.spec.ts` | The suite printed in the article: `createTestApp({ platform })` boots the app as each platform, with no port, and hands the kernel a ready event. |
| `tests/support.ts` | How each context is booted and called. |

`tests/contexts.spec.ts` boots the real application on each adapter and calls it the way its platform does:

| Context | What the adapter receives | What it answers |
|---|---|---|
| Node | a real HTTP request over a socket, to a server on a free port | a Node `ServerResponse`, read by `fetch` |
| AWS Lambda | an API Gateway HTTP API (payload 2.0) event, handed to the handler | the `{ statusCode, headers, body }` object Lambda returns |
| fetch | a Web `Request`, handed to the `fetch` of the edge entry | a Web `Response` |

The operations are written once (a task, a creation, ids from titles with stray blanks, four refusals with a `400` or a `404`) and run on all three. A last test runs each operation on all three runtimes and compares the three answers with each other. Nothing is mocked: no decorator is replaced, no event is faked past the platform's own shape.

### See one fix reach all three

The domain names a task by its title, and a run of blanks between two words is one separator. Break that on purpose, in `app/domain/task.ts`:

```ts
export function idFromTitle (title: string): string {
  return title.toLowerCase().split(' ').join('-')   // was: title.trim().toLowerCase().split(/\s+/).join('-')
}
```

`npm test` fails: the domain tests, and the operation *names a task the same whatever blanks surround its words*, once on Node, once on Lambda and once on fetch. Restore the line and all three pass again. There is one rule and no runtime has a copy of it, so a bug fixed in the domain is fixed in every runtime.

## The edge entry

The edge is the exception, and only for the entry. Three things to know:

- **The modules are listed by hand.** The helper does not scan `app/`, so a controller you add under `app/` is also added to the list in `edge.ts`. The `contexts` suite catches a route that the edge does not have if you add an operation for it to the table.
- **Bundle it with the decorators compiled as the 2023-11 proposal.** `stone build` does this for `dist/server.mjs`. A host's bundler does only if you let it. `tsconfig.json` sets `experimentalDecorators: true`, for the typings, and a bundler that reads it emits the legacy form: the entry then fails at boot with `SetupError: Class decorators must be used with the 2023-11 decorators proposal`. `tsconfig.edge.json` turns the flag off, and `npm run build:edge` uses it. Give your host's build the same.
- **The edge bundle still imports Node built-ins.** The HTTP layer and some of its dependencies use `node:crypto`, `node:fs` and `node:path`, among others, so the host has to provide Node compatibility. Check that against the host you target, and test on the host you ship to: the handler follows the Web `Request` and `Response` contract those hosts call, and that is all this starter checks.

## Make it yours

- **Add a route.** Write the handler in `app/`. It runs on all three runtimes. For the edge, add the controller to the list in `edge.ts`.
- **Add a platform.** Install its adapter and add its decorator to the manifest. HTTP adapters also ship for GCP Cloud Functions, Azure Functions, Alibaba Cloud Function Compute and Tencent Cloud SCF. A platform with none needs a package, not a change to the domain.
- **Write the manifest in the imperative style.** This starter uses decorators only, like the other blog starters. The `define*` helpers and the adapters' blueprints declare the same thing, and `basic-service-declarative` and `basic-service-imperative` in `@stone-js/starters` show both styles.

## What this does not do

- **No browser and no mobile context.** `@stone-js/browser-adapter` is built for the client, separately from the server bundle, and a mobile app has its own adapter and build. This starter is the three server-side contexts. The `monorepo-declarative` starter of `@stone-js/starters` shares a domain between a web app and a React Native one.
- **The platforms stay different.** The domain is portable. The limits, timeouts, cold starts and services around a Lambda function or an edge worker are not, and they remain yours to handle. Nothing here deploys anything: the Lambda and edge commands above call the built files locally.
- **Nothing is kept between events.** Each event gets a fresh container, so `taskStatus()` cannot look a task up: it answers that a task is open, and stands in for a store. Anything that must outlive a request (a session, a counter, a cache) belongs in a store you choose, one the runtime can reach.
- **It does not validate input.** `POST /tasks` reads a title, refuses a blank one or one that is not text, and stops there. A real app validates the body (see the isomorphic validation starter).
- **The same answer stops where the adapter answers for itself.** For anything the domain and the router handle (a task, a blank title, an unknown route) the three give the same status, the same content type and the same JSON body. A request an adapter refuses before the domain runs, a body that is not valid JSON for instance, is a `400` on all three, but each adapter words the refusal itself and the three do not word it the same. The tests check the status only.
- **A hand-written Lambda event needs `content-length`.** API Gateway sends it with every body, and the Lambda adapter reads a body only when the event carries `content-length` or `transfer-encoding`. An event written by hand without it arrives with no body, and the only trace is a line at the `debug` level. The events in `tests/support.ts` and `scripts/invoke.mjs` carry it.

## Learn more

- [One domain, three runtimes](https://stonejs.dev/blog/one-domain-three-runtimes), the article this starter goes with
- [Adapters](https://stonejs.dev/docs/foundations/adapters) and [Superposition and collapse](https://stonejs.dev/docs/foundations/superposition), how one adapter is selected
- [Fetch](https://stonejs.dev/docs/adapters/fetch) and [AWS Lambda](https://stonejs.dev/docs/adapters/aws-lambda), each deploy
- [Testing](https://stonejs.dev/docs/extensions/testing), the per-platform suite
