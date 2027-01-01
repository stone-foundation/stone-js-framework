# Stone.js - Node HTTP Adapter

[![npm license](https://img.shields.io/npm/l/@stone-js/node-http-adapter)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/node-http-adapter)](https://www.npmjs.com/package/@stone-js/node-http-adapter)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/node-http-adapter)](https://www.npmjs.com/package/@stone-js/node-http-adapter)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

The **Node HTTP Adapter** enables your Stone.js application to run in any Node.js HTTP environment. It provides a low-level bridge between raw Node HTTP events and the internal event system of Stone.js, fully aligned with the Continuum Architecture.

---

## Introduction

In Stone.js, **adapters** are the translation layer between the outside world and your internal logic. The Node HTTP Adapter handles incoming HTTP requests from Node’s built-in `http` module, transforming them into standardized `IncomingEvent` objects, and turning your system’s `OutgoingResponse` back into proper HTTP responses.

This adapter allows your Stone.js app to behave like a traditional web server, without requiring Express or any framework overhead, while still benefiting from Stone.js’s unified event model, clean lifecycle, and platform independence.

## Installation

```bash
npm install @stone-js/node-http-adapter
```

> This package is **pure ESM**. Make sure your project uses ESM (`"type": "module"` in `package.json`) or configure your tooling accordingly.

## Usage

You can integrate the adapter either declaratively with a decorator or imperatively using the `nodeHttpAdapterBlueprint`.

### Declarative API

```ts
import { NodeHttp } from '@stone-js/node-http-adapter'
import { StoneApp, IncomingEvent, IEventHandler } from '@stone-js/core'

@StoneApp()
@NodeHttp({ url: 'http://localhost:8081' })
export class Application implements IEventHandler<IncomingEvent> {
  handle(event: IncomingEvent) {
    const name = event.get<string>('name', 'World')
    return { message: `Hello ${name}` }
  }
}
```

### Imperative API

```ts
import { defineStoneApp, IncomingEvent, defineConfig, IBlueprint } from '@stone-js/core'
import { nodeHttpAdapterBlueprint, NODE_HTTP_PLATFORM } from '@stone-js/node-http-adapter'

const handler = (event: IncomingEvent) => {
  const name = event.get<string>('name', 'World')
  return { message: `Hi ${name}` }
}

export const App = defineStoneApp(handler, {}, [nodeHttpAdapterBlueprint])

export const AppConfig = defineConfig({
  afterConfigure(blueprint: IBlueprint) {
    if (blueprint.is('stone.adapter.platform', NODE_HTTP_PLATFORM)) {
      blueprint.set('stone.adapter.url', 'http://localhost:8081')
    }
  }
})
```

## What It Enables

* **Universal HTTP Support**
  Run your Stone.js app on any Node.js HTTP server. No Express or external framework needed.

* **Full Continuum Integration**
  HTTP becomes a native dimension of your system: requests and responses are transformed into `IncomingEvent` and `OutgoingResponse`, respecting the Continuum model.

* **Server-Level Middleware**
  Add `serverMiddleware[]` to intercept raw HTTP traffic before Stone.js handles it. Works with most connect-style middlewares.

* **Lifecycle and Hook Support**
  Includes support for `onStart`, `onStop`, error hooks, and adapter middleware pipelines.

* **Rich Event Context**
  Access IP, cookies, headers, body, uploaded files, and more in a normalized and typed format.

* **Streaming & File Uploads**
  Direct access to Node’s `IncomingMessage` and `ServerResponse` for advanced use cases like streaming or file handling.

* **First-Class TypeScript Support**
  Strong typings for all configuration, events, and response types.

* **Built-in Error Handling**
  Customize how errors are caught and transformed into HTTP responses.

## Configuration Options

| Option               | Type                                      | Description                                                     |
| -------------------- | ----------------------------------------- | --------------------------------------------------------------- |
| `url`                | `string`                                  | Address the server listens on. Example: `http://127.0.0.1:3000`. Left out: `http://localhost:8080`, or what `PORT` and `HOST` say (see below) |
| `isSsl`              | `boolean`                                 | Whether the server speaks HTTPS. Left out: decided by the scheme of `url` and the TLS material in `server` (see below) |
| `server`             | `NodeServerOptions`                       | Native Node server configuration (`key`, `cert` or `pfx` for TLS) |
| `printUrls`          | `boolean`                                 | Announce where the server listens once it is bound. `false` keeps it silent (see below) |
| `serverMiddleware[]` | `Array<(req, res, next) => void>`         | Platform-level connect-like middleware before Stone.js kicks in |
| `alias`              | `string`                                  | Optional name for referencing the adapter                       |
| `default`            | `boolean`                                 | Set as default adapter for the app                              |
| `current`            | `boolean`                                 | Mark this as the active adapter during runtime                  |
| `middleware[]`       | `AdapterMixedPipeType[]`                  | Middleware for request/response within the Stone.js lifecycle   |
| `errorHandlers`      | `Record<string, MetaAdapterErrorHandler>` | Fine-grained adapter-level error handling                       |

`default: true` chooses the adapter everywhere, including in a runtime where another adapter would have marked itself the default: an explicit default is not weighed against the environment, and when two adapters end up marked, the first in the list wins. To run different adapters in different environments, put the default in the configuration of each environment instead of on the adapter's decorator.

## Where the server listens

The server listens on the address you declare, exactly as you wrote it:

```ts
@NodeHttp({ default: true, url: 'http://127.0.0.1:3000' })
```

* **A declaration wins.** `url` is the address, host and port, and the `PORT` and `HOST` environment variables do not override it. That holds whatever you wrote: `url: 'http://localhost:8080'` is a declaration like any other, even though it spells the default.
* **The default yields to the platform.** While you declare no `url`, the server listens on `http://localhost:8080`, `PORT` sets the port and `HOST` the interface. When only `PORT` is set the server listens on every interface, because a platform that assigns a port reaches the process from outside. Locally, with nothing set, the default stays on loopback. The default is not written in the blueprint, which is how the adapter knows nothing was declared. To let the platform decide when your own variable is not set, leave `url` out in that case: `url: process.env.PUBLIC_URL` is `undefined` when the variable is missing, and `undefined` declares nothing.
* **IPv6 is written the way a URL writes it**, in brackets: `http://[::1]:3000` for loopback, `http://[::]:3000` for every interface. `HOST=::1` and `HOST=::` work without brackets.
* **Port `0` means any free port.** The adapter announces the port the operating system chose, so tooling that reads the announcement (the SSG crawler does) follows it.

### HTTP or HTTPS

`isSsl` decides the protocol the server speaks, when you set it, in either direction. When you do not, the scheme of `url` decides, with the evidence beside it:

```ts
@NodeHttp({
  default: true,
  url: 'https://localhost:3443',
  server: { key: readFileSync('key.pem'), cert: readFileSync('cert.pem') }
})
```

* **`https` and TLS material** (`key` and `cert`, a `pfx`, a `SNICallback` or a `secureContext` in `server`): the server speaks HTTPS, no `isSsl` needed.
* **`https` and no TLS material**: the server speaks plain HTTP and says so once at start, with what to write to get HTTPS (`isSsl: true`, plus `key` and `cert` in `server`). This is a warning and not an error, because the URL may be the public address of a server behind a proxy that terminates TLS.
* **`isSsl: false` with an `https` URL**: plain HTTP, and the same warning.
* **`http` with `isSsl: true`**: HTTPS, as before.

The announcement always says the scheme the server really speaks.

### The announcement

With `printUrls` on (a server built by `stone build` turns it on unless you say otherwise), the adapter announces where it really answers once it is bound:

```
  ➜  Local:    http://127.0.0.1:3000/
```

That line is the address to connect to, not an echo of the declaration: the real port, the scheme the server speaks, and for a server bound to every IPv4 interface (`0.0.0.0`) the loopback address `127.0.0.1` that answers. `stone build --ssg` reads this line to know where to crawl.

The announcement and the HTTPS warning above are log lines, so they follow the log level of the application (`stone.logger.level`): the default level only shows errors, and `info` shows the announcement.

`printUrls: false` keeps the server silent. A process that a tool starts can still ask for the line with `STONE_PRINT_URLS=true` (or `1`) in its environment, which is what `stone build --ssg` does for the server it crawls, so an application that is silent on purpose, or one left at the default log level, can be pre-rendered. That line is written to the standard output whatever the log level, and the request travels only in the environment of that process: the same application started any other way stays as silent as it was written.

This is the address of the Node HTTP server, which is what runs in production and in `stone build --ssg`. `stone dev` and `stone preview` for a React application start Vite's own development and preview servers instead, and those are configured under `vite.server` and `vite.preview` in `stone.config.mjs`.

## File Uploads and Request Limits

**Uploads are opt-in.** A `multipart/form-data` request is parsed only when `MetaFilesEventMiddleware` is part of the adapter middleware: a parsed file is written to a temporary file that stays on disk until your application moves or deletes it, so turning that on is a decision of the application, never a default. Without it, a multipart request is refused with **415** and a message that says how to enable the parser. It is never answered `200` with an empty body.

```ts
import { NodeHttp, MetaFilesEventMiddleware } from '@stone-js/node-http-adapter'

@NodeHttp({ middleware: [MetaFilesEventMiddleware] })
export class Application {}
```

An upload is bounded by `stone.http.files.upload.limits`. Sizes are a number of bytes or a string (`'512kb'`, `'10mb'`, `'1.5gb'`, any case), counts are numbers, and a limit left out keeps its default. A value that cannot be read stops the application at startup instead of lifting the limit.

| Limit           | Default  | Meaning                                              |
| --------------- | -------- | ---------------------------------------------------- |
| `fileSize`      | `'10mb'` | The largest file.                                    |
| `fieldSize`     | `'1mb'`  | The largest value of a form field.                   |
| `fieldNameSize` | `100`    | The longest field name, in bytes.                    |
| `files`         | `20`     | The most files in one request.                       |
| `fields`        | `1000`   | The most form fields in one request.                 |
| `parts`         | `1020`   | The most parts, files and fields together.           |

```ts
blueprint.set('stone.http.files.upload.limits.fileSize', '5mb')
blueprint.set('stone.http.limits.maxCookies', 20)
```

A request that goes beyond an upload limit is answered **413**, and the temporary files already written for it are removed. A host that is not trusted and a cookie whose signature does not verify are answered **400**. So is a request line that names another origin (`GET //other.example/x`, `GET /\other.example/x`, `GET http://other.example/x`: the host of an event is the `Host` header, never the request line) and a request with no `Host` header (an HTTP/1.0 request on Node excepted). A `stone.http.body.limit` that is not a size answers **500** on every request and the log names the key, rather than running with a limit you did not choose.

Every limit a request can go beyond is a default you can change:

| Key                                    | Bounds                                                                     | Default   | Answer |
| -------------------------------------- | -------------------------------------------------------------------------- | --------- | ------ |
| `stone.http.limits.maxHeaders`         | The number of headers in a request                                         | `100`     | `431`  |
| `stone.http.limits.maxCookies`         | The number of cookies in a request                                         | `50`      | `431`  |
| `stone.adapter.server.maxHeadersCount` | The number of raw headers Node accepts, `Host` included (Node's own limit) | `100`     | `431`  |
| `stone.adapter.server.maxHeaderSize`   | The size of all the headers, in bytes (Node's own limit)                   | `16384`   | `431`  |
| `stone.http.body.limit`                | The size of a request body (JSON, form, text, binary)                      | `'100kb'` | `413`  |
| `stone.http.files.upload.limits.*`     | An upload, see the table above                                             | see above | `413`  |
| A multipart request nothing parses     | Uploads are opt-in                                                         |           | `415`  |

`0` turns off the header and cookie checks of Stone.js, and nothing else: for a size or a count, write the value you want. The header and cookie limits belong to `@stone-js/http-core` and apply on every HTTP adapter. Node counts every raw header of a request, `Host` included, and refuses with `431` by itself, before Stone.js sees the request, beyond `stone.adapter.server.maxHeadersCount` (`100` by default) or when the headers together are larger than `stone.adapter.server.maxHeaderSize` (`16384` bytes by default). To accept more headers, raise `maxHeadersCount` as well as `stone.http.limits.maxHeaders`; to accept larger ones, raise `maxHeaderSize`. Both are options of the `server` of `@NodeHttp`, and both can be set one key at a time with `blueprint.set('stone.adapter.server.maxHeadersCount', 200)`.

### When a default refuses a request

These are defaults, so a refusal says where the number comes from. Next to the response, the adapter writes one line at the `info` level that names the limit, its key and value, the shortest way to raise it, and the address of the documentation:

```
Request refused with 431: it carries 51 cookies (limit stone.http.limits.maxCookies: 50). Raise the limit with blueprint.set('stone.http.limits.maxCookies', 100) in a configuration step, or set it to 0 to turn the check off. Documentation: https://stonejs.dev/docs/adapters/node-http#request-limits
```

The line carries counts and key names, never a header, a cookie or a value of the request, and it goes to the log only: the client receives the same answer as without it. It is written for every refusal in the table above (the header and cookie ones of Stone.js by `@stone-js/http-core`, on every HTTP adapter), and also when it is Node that refuses the headers:

```
Request refused with 431: Node itself refused the headers, which are too many (limit stone.adapter.server.maxHeadersCount: 100) or too large (limit stone.adapter.server.maxHeaderSize: 16384 bytes). Raise the one that applies with blueprint.set('stone.adapter.server.maxHeadersCount', 200) or blueprint.set('stone.adapter.server.maxHeaderSize', 32768) in a configuration step, and raise stone.http.limits.maxHeaders along with the first one. Documentation: https://stonejs.dev/docs/adapters/node-http#request-limits
```

Node reports a request with too many headers and one with headers that are too large the same way, so the line names both keys, and only the count when the size is the one that is left. Those thresholds are Node's, not Stone.js's. The adapter answers such a request with the very bytes Node writes by itself (`431` here, `413`, `408` or `400` for the other requests Node cannot parse) and writes nothing to a socket that is gone or that is already answering another request.

It follows the log level of the application (`stone.logger.level`): the default level only shows errors, so the line stays out of the console until the level is lowered to `info`. At the default level you still see the refusal itself, as an error line with its short message.

```ts
@StoneApp({ name: 'tasks', logger: { level: LogLevel.INFO } })
```

The full description, with both configuration styles, is in the documentation: https://stonejs.dev/docs/adapters/node-http#request-limits

## Adapter Context Shape

When middleware or integration hooks execute, they receive the following context object:

```ts
interface NodeHttpAdapterContext {
  rawEvent: IncomingMessage;
  rawResponse?: ServerResponse;
  executionContext: NodeHttpServer;
  incomingEvent?: IncomingHttpEvent;
  outgoingResponse?: OutgoingHttpResponse;
  incomingEventBuilder: IAdapterEventBuilder<IncomingHttpEventOptions, IncomingHttpEvent>;
  rawResponseBuilder: IAdapterEventBuilder<RawHttpResponseOptions, IRawResponseWrapper<ServerResponse>>;
}
```

These values expose the full HTTP lifecycle and provide access to Stone.js event builders.

### Incoming HTTP Event Options

```ts
interface IncomingHttpEventOptions {
  url: URL;
  ip: string;
  ips?: string[];
  protocol?: string;
  method?: HttpMethods;
  queryString?: string;
  cookies?: CookieCollection;
  body?: Record<string, unknown>;
  files?: Record<string, UploadedFile[]>;
  headers?: Record<string, string> | Headers;
}
```

### Raw HTTP Response Options

```ts
interface RawHttpResponseOptions {
  body: unknown;
  charset?: string;
  statusCode: number;
  statusMessage: string;
  headers: Map<string, string> | Headers;
  streamFile?: () => void | Promise<void>;
}
```

This context flows through all adapter middleware and hooks.

## Summary

The `@stone-js/node-http-adapter` brings your Stone.js application to life in the HTTP world. With seamless integration, native Node support, and complete event transformation, you can build modern APIs, websites, or microservices that feel as fast and flexible as Node, but with the architectural rigor of Stone.js.

## Learn More

This package is part of the Stone.js ecosystem, a modern JavaScript framework built around the Continuum Architecture.

Explore the full documentation: [https://stonejs.dev](https://stonejs.dev)

## API documentation

* [API](https://stonejs.dev/api)

## Contributing

See [Contributing Guide](https://github.com/stone-foundation/stone-js-framework/blob/main/CONTRIBUTING.md)
