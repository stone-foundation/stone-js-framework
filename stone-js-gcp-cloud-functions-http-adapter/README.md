# Stone.js - GCP Cloud Functions HTTP Adapter

[![npm license](https://img.shields.io/npm/l/@stone-js/gcp-cloud-functions-http-adapter)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/gcp-cloud-functions-http-adapter)](https://www.npmjs.com/package/@stone-js/gcp-cloud-functions-http-adapter)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/gcp-cloud-functions-http-adapter)](https://www.npmjs.com/package/@stone-js/gcp-cloud-functions-http-adapter)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

The **GCP Cloud Functions HTTP Adapter** lets your Stone.js application run on Google Cloud Functions HTTP triggers, unchanged. It bridges the Functions Framework's Express-flavoured `(req, res)` call to the Stone.js event system, fully aligned with the Continuum Architecture.

---

## Introduction

In Stone.js, **adapters** are the translation layer between a platform and your domain. Google Cloud Functions invokes an HTTP function with the [Functions Framework](https://github.com/GoogleCloudPlatform/functions-framework-nodejs) `(req, res)` signature (`req` extends Node's `IncomingMessage`). This adapter turns that request into a standardized `IncomingHttpEvent`, runs it through your kernel, and writes the `OutgoingHttpResponse` back onto the response, so your routes, validation, cookies and file uploads run on Cloud Functions with no changes to the domain.

Unlike the Node HTTP adapter, it does **not** create or own an HTTP server: the platform owns the process lifecycle and the socket. `run()` returns the handler the Functions Framework invokes per request.

> **Cloud Run** runs a container with an ordinary long-running HTTP server, so it does not need this adapter, use [`@stone-js/node-http-adapter`](https://www.npmjs.com/package/@stone-js/node-http-adapter) as-is. This adapter is specifically for the event-driven Cloud Functions runtime (1st and 2nd gen).

## Installation

```bash
npm install @stone-js/gcp-cloud-functions-http-adapter
# or
pnpm add @stone-js/gcp-cloud-functions-http-adapter
# or
yarn add @stone-js/gcp-cloud-functions-http-adapter
```

> Requires `@stone-js/core`, `@stone-js/http-core` and `@stone-js/filesystem` as peer dependencies.

## Usage

Declarative (decorator):

```ts
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { GcpCloudFunctionsHttp } from '@stone-js/gcp-cloud-functions-http-adapter'

@GcpCloudFunctionsHttp()
@Routing()
@StoneApp({ name: 'tasks' })
export class Application {}
```

Imperative (blueprint):

```ts
import { defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { gcpCloudFunctionsHttpAdapterBlueprint } from '@stone-js/gcp-cloud-functions-http-adapter'

export const App = defineStoneApp(
  { name: 'tasks' },
  [routerBlueprint, gcpCloudFunctionsHttpAdapterBlueprint]
)
```

`run()` returns the `(req, res)` handler you register with the Functions Framework (pass `App` instead of `Application` with the imperative form):

```ts
import * as functions from '@google-cloud/functions-framework'
import { stoneApp } from '@stone-js/core'
import { Application } from './Application'

functions.http('stone', await stoneApp({ modules: [Application] }).run())
```

### Request bodies

The Functions Framework consumes the request stream before your handler runs and keeps the untouched bytes on `rawBody`. The adapter reads those bytes by the rule every HTTP adapter shares, whatever the framework's own body parser made of them, with nothing to add to your configuration:

| The request | `event.body` in your handler |
| ----------- | ---------------------------- |
| `application/json` and any `+json` type | the parsed object or array. A body that is not valid JSON, a JSON scalar or a key that would poison a prototype (`__proto__`) is a `400`. An empty body gives `{}` |
| `application/x-www-form-urlencoded` | a plain object, one key per field name. A name that comes twice gives an array. Names are not paths: `user[name]` is a key, not a nested object |
| `text/*` | a string |
| `application/octet-stream` | a `Buffer` with the exact bytes |
| `multipart/form-data` | `415`, unless `MetaFilesEventMiddleware` is among the adapter middleware |
| any other type, or none | `{}` |

Every HTTP adapter reads a body by this one rule, written once in `@stone-js/http-core`. Text is decoded with the charset the request declares, and with `stone.http.body.defaultCharset` (`utf-8`) when it declares none.

A body the client sent that cannot be read is answered as the client's mistake, before your handler runs: `400` for a JSON body that is not valid JSON or is a scalar, `413` for a body larger than `stone.http.body.limit` (`100kb` by default), `415` for a charset nothing can decode or a multipart body nothing parses. The payload as the client sent it stays available as text on `event.metadata.rawBody` (webhook signature verification, etc.). That text is the bytes decoded as UTF-8, so for a binary body read the exact bytes from `event.body` or from `event.source.rawEvent.rawBody`.

The platform bounds the body first, and `stone.http.body.limit` bounds it again: the Functions Framework has read the whole request before your function runs, so the limit of the framework and of the platform is the first one that applies. The adapter then reads the bytes the framework kept on `rawBody` and refuses a body larger than `stone.http.body.limit` with a `413`, with or without `MetaBodyEventMiddleware`. A value that is not a size answers `500` and the log names the key. `MetaBodyEventMiddleware` also reads the live stream, with the same limit, when the function runs without the framework (a local invocation). The method override of a form needs no middleware: the adapter reads the `X-HTTP-Method-Override` header and the `$method$` field of the parsed body when `stone.http.allowMethodOverride` is `true`.

## Deploy

```bash
gcloud functions deploy tasks \
  --gen2 --runtime=nodejs20 \
  --trigger-http --entry-point=stone --allow-unauthenticated
```

## Documentation

See the [official documentation](https://stonejs.dev/docs/adapters/gcp-cloud-functions) for the full guide.

## License

[MIT](./LICENSE)
