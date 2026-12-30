---
name: stone-js-adapters
description: Explains how a Stone.js app picks where it runs and how it stacks adapters, covering every adapter package (Node HTTP, AWS Lambda, Google Cloud Functions, Azure Functions, Tencent SCF, Alibaba FC, Fetch and edge, browser, CLI, React Native, WebSocket), the decorator or the blueprint but never both, how one adapter is selected at run time, what each adapter imposes and how a failure surfaces on each platform. Load when choosing where an app runs, when adding a deploy target, when stacking several adapters, or on the errors "No adapter resolver provided" and "No adapters provided". The stone_adapters MCP tool inspects the targets.
---

# Adapters: where the app runs

An adapter is the Integration dimension: it captures a platform's raw cause, turns it into an `IncomingEvent`,
lets the kernel apply your domain, and turns the response into the platform's native effect. The domain never
changes; you choose the adapter. The kernel stays platform-agnostic: HTTP, CLI or browser vocabulary belongs to
the adapter and to the packages built on it, never to a handler that a queue or a bus also calls.

## Pick the adapter

| The app runs as | Package | Decorator | Blueprint | Platform constant |
|---|---|---|---|---|
| An HTTP server on Node | `@stone-js/node-http-adapter` | `@NodeHttp()` | `nodeHttpAdapterBlueprint` | `NODE_HTTP_PLATFORM` |
| A console command | `@stone-js/node-cli-adapter` | `@NodeConsole()` | `nodeConsoleAdapterBlueprint` | `NODE_CONSOLE_PLATFORM` |
| A Web-standard handler (Cloudflare, Deno, Bun, Vercel, Netlify) | `@stone-js/fetch-adapter`, helpers in `@stone-js/edge-adapter` | `@Fetch()` | `fetchAdapterBlueprint` | `FETCH_PLATFORM` |
| A function on a cloud platform | see `stone-js-faas` | `@AwsLambda()`, `@GcpCloudFunctions()`, ... | `awsLambdaAdapterBlueprint`, ... | `AWS_LAMBDA_PLATFORM`, ... |
| A browser application | `@stone-js/browser-adapter` | `@Browser()` | `browserAdapterBlueprint` | `BROWSER_PLATFORM` |
| A phone application | `@stone-js/react-native-adapter` | `@ReactNative()` | `reactNativeAdapterBlueprint` | `REACT_NATIVE_PLATFORM` |
| A WebSocket server | `@stone-js/node-ws-adapter`, `@stone-js/aws-apigw-ws-adapter` | `@NodeWs()`, `@ApiGatewayWs()` | `nodeWsAdapterBlueprint`, `apiGatewayWsAdapterBlueprint` | `NODE_WS_PLATFORM`, `AWS_APIGW_WS_PLATFORM` |

A function platform has two adapters: the plain one for queue, timer and bus triggers, the `-http` one for HTTP
triggers (`@AwsLambdaHttp()`). Cloud Run and Alibaba FC 3.0 run an ordinary server: use `@NodeHttp()`.

## One adapter: decorator or blueprint, never both

```ts
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { NodeHttp } from '@stone-js/node-http-adapter'

@Routing()
@NodeHttp({ url: 'http://127.0.0.1:8080', printUrls: false })
@StoneApp({ name: 'hello' })
export class Application {}
```

```js
import { defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'

export const Application = defineStoneApp(
  { name: 'hello' },
  [routerBlueprint, nodeHttpAdapterBlueprint]
)
```

The decorator options ARE the adapter's configuration (`stone.adapter.*`). In the blueprint form, set an option
once the adapter is selected, in an `afterConfigure` hook:

```js
import { defineConfig } from '@stone-js/core'
import { NODE_HTTP_PLATFORM } from '@stone-js/node-http-adapter'

export const AdapterConfig = defineConfig({
  afterConfigure (blueprint) {
    if (blueprint.is('stone.adapter.platform', NODE_HTTP_PLATFORM)) {
      blueprint.set('stone.adapter.url', 'http://127.0.0.1:8080')
    }
  }
})
```

Pick one way per adapter. Enabling the
same adapter twice, once by decorator and once by blueprint, registers it twice. Off its platform neither copy is
selected, and the app dies with
`IntegrationError: No adapter resolver provided. Ensure that a valid adapter resolver is configured under "stone.adapter.resolver"`.
That message also means "no adapter was selected at all", so read it as such.

## Several adapters: one is selected at run time

Stack adapters to ship one artifact to several places. Selection happens when the app runs, not when it is
built, and the first rule that matches wins:

1. a single adapter is the one;
2. the adapter marked `current: true`;
3. the adapter whose `alias` is `stone.adapter.alias`;
4. the adapter whose `platform` is `stone.adapter.platform`;
5. the adapter marked `default: true`.

Cloud adapters mark themselves `default` when their platform's variable exists (`AWS_LAMBDA_FUNCTION_NAME` on
Lambda), so the same bundle is Lambda on Lambda. With nothing marked and nothing pinned, nothing is selected.
Pin from the manifest with the `adapter` option of the app: only its `platform` and `alias` are read, before the
selection (every other key of that option is replaced by the selected adapter's own configuration).

```ts
import { StoneApp, IncomingEvent } from '@stone-js/core'
import { AwsLambda } from '@stone-js/aws-lambda-adapter'
import { GcpCloudFunctions, GCP_CLOUD_FUNCTIONS_PLATFORM } from '@stone-js/gcp-cloud-functions-adapter'

@AwsLambda()
@GcpCloudFunctions()
@StoneApp({ name: 'workers', adapter: { platform: GCP_CLOUD_FUNCTIONS_PLATFORM } })
export class Application {
  handle (event: IncomingEvent) { return { ok: true } }
}
```

```js
import { defineStoneApp } from '@stone-js/core'
import { awsLambdaAdapterBlueprint } from '@stone-js/aws-lambda-adapter'
import { gcpCloudFunctionsAdapterBlueprint, GCP_CLOUD_FUNCTIONS_PLATFORM } from '@stone-js/gcp-cloud-functions-adapter'

export const Application = defineStoneApp(
  { name: 'workers', adapter: { platform: GCP_CLOUD_FUNCTIONS_PLATFORM } },
  [awsLambdaAdapterBlueprint, gcpCloudFunctionsAdapterBlueprint]
)
```

The key is `adapter`: a key called `adapterAlias` on the manifest is not read. Check what was selected with the
`stone_adapters` MCP tool or `stone_config` on `stone.adapter`.

## What each adapter imposes

- **Node HTTP**: `run()` starts the server and returns it (a Node `http.Server`). The default URL is
  `http://localhost:8080`. While the URL is still the default, `PORT` sets the port and the host becomes `0.0.0.0`
  (or `HOST`), which is what Cloud Run, Heroku or Fly need; a `url` you wrote always wins. It needs the
  `@stone-js/http-core` blueprint (the adapter brings it) and a router for routes.
- **Function platforms**: the platform calls the handler `run()` returns; the entry file does
  `export const handler = await stoneApp({ modules }).run()`. Every invocation builds a kernel again. Details,
  return values and failures in `stone-js-faas`.
- **Browser and React Native**: need a browser or a phone. Started in Node, the browser adapter throws
  `BrowserAdapterError: This \`BrowserAdapter\` must be used only in Browser context.` They carry the view layer:
  see `stone-js-react` and `stone-js-mobile`.
- **CLI**: commands are contributed to `stone.adapter.commands`; the CLI discovers them (see
  `stone-js-build-and-cli`).

An adapter owns Integration only. It must not own routing or a dispatcher: the kernel routes.

## Failures on each platform

| Adapter | A handler that throws |
|---|---|
| Node HTTP | the error is logged and the client gets `500 {"error":"Internal Server Error"}`; a missing route is `404` |
| `-http` on a function platform | the invocation resolves with a `500` response (Lambda HTTP measured) |
| Non-HTTP function platform | the invocation REJECTS, so the platform retries; `rethrowOnError: false` opts out |

A browser, CLI or React Native failure is rendered or logged by that platform's error page or command output; it
is not covered here. Replace the default error response by registering an adapter error handler for the platform
and the `default` error.

## Test the platform, not only the domain

`createTestApp()` swaps the adapter for a test adapter: right for routes and services, blind to what the platform
sees. Use `stoneApp({ modules }).run()` and call the handler or the server for that (see `stone-js-faas` and
`stone-js-testing`). For a Node server use an ephemeral port: `url: 'http://127.0.0.1:0'`, then read
`server.address().port` and close the server.

## Known limits

- The CLI, React Native and WebSocket adapters were not started for this skill, and the browser adapter was only
  started in Node: their rows above come from the package exports, not from a run.
