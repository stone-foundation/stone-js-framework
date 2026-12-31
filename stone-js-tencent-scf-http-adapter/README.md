# Stone.js - Tencent SCF HTTP Adapter

[![npm license](https://img.shields.io/npm/l/@stone-js/tencent-scf-http-adapter)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/tencent-scf-http-adapter)](https://www.npmjs.com/package/@stone-js/tencent-scf-http-adapter)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/tencent-scf-http-adapter)](https://www.npmjs.com/package/@stone-js/tencent-scf-http-adapter)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

The **Tencent SCF HTTP Adapter** lets your Stone.js application run on Tencent Cloud Serverless Cloud Function HTTP triggers, unchanged. SCF fronts HTTP with API Gateway's proxy integration, so the adapter normalizes that event into an intention and returns the `{ statusCode, headers, body, isBase64Encoded }` response the gateway expects, fully aligned with the Continuum Architecture.

---

## Introduction

In Stone.js, **adapters** are the translation layer between a platform and your domain. Tencent SCF invokes an HTTP function via API Gateway with `(event, context)`, where `event` is a proxy payload (`httpMethod`, `path`, `headers`, `queryString`, `body`, `isBase64Encoded`). This adapter turns it into a standardized `IncomingHttpEvent`, runs it through your kernel, and returns the proxy response, so your routes, validation and cookies run on SCF with no changes to the domain.

It does **not** own a server: `run()` returns the `(event, context)` handler SCF invokes.

## Installation

```bash
npm install @stone-js/tencent-scf-http-adapter
# or
pnpm add @stone-js/tencent-scf-http-adapter
# or
yarn add @stone-js/tencent-scf-http-adapter
```

> Requires `@stone-js/core`, `@stone-js/http-core`, `@stone-js/filesystem` and `@stone-js/env` as peer dependencies.

## Usage

Declarative (decorator):

```ts
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { TencentScfHttp } from '@stone-js/tencent-scf-http-adapter'

@TencentScfHttp()
@Routing()
@StoneApp({ name: 'tasks' })
export class Application {}
```

Imperative (blueprint):

```ts
import { defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { tencentScfHttpAdapterBlueprint } from '@stone-js/tencent-scf-http-adapter'

export const App = defineStoneApp(
  { name: 'tasks' },
  [routerBlueprint, tencentScfHttpAdapterBlueprint]
)
```

`run()` returns the `(event, context)` handler SCF invokes. This package is an ES module, so the function entry is one too (pass `App` instead of `Application` with the imperative form):

```ts
import { stoneApp } from '@stone-js/core'
import { Application } from './Application'

export const main_handler = await stoneApp({ modules: [Application] }).run()
```

> Enable **API Gateway proxy integration** ("集成响应" / base64 for binary) so SCF passes the full request event and returns the structured response.

### Request bodies

The adapter reads the body for you, according to the request's `Content-Type`, with nothing to add to your configuration:

| The request | `event.body` in your handler |
| ----------- | ---------------------------- |
| `application/json` and any `+json` type | the parsed object or array. A body that is not valid JSON, a JSON scalar or a key that would poison a prototype (`__proto__`) is a `400`. An empty body gives `{}` |
| `application/x-www-form-urlencoded` | a plain object, one key per field name. A name that comes twice gives an array. Names are not paths: `user[name]` is a key, not a nested object |
| `text/*` | a string |
| `application/octet-stream` | a `Buffer` (base64 encoded by the gateway) with the exact bytes |
| `multipart/form-data` | `415`, unless `MetaFilesEventMiddleware` is among the adapter middleware |
| any other type, or none | `{}` |

Every HTTP adapter reads a body by this one rule, written once in `@stone-js/http-core`. Text is decoded with the charset the request declares, and with `stone.http.body.defaultCharset` (`utf-8`) when it declares none.

A body the client sent that cannot be read is answered by the adapter, before your handler runs, as the client's mistake and not as a server error:

| The request | The adapter answers |
| ----------- | ------------------- |
| A body that is not valid JSON, a JSON scalar, or a JSON key that would poison a prototype | `400 Bad Request` |
| A body larger than `stone.http.body.limit` (`100kb` by default) | `413 Payload Too Large` |
| A charset nothing can decode, or a multipart body when nothing parses uploads | `415 Unsupported Media Type` |

## Documentation

See the [official documentation](https://stonejs.dev/docs/adapters/tencent-scf) for the full guide.

## License

[MIT](./LICENSE)
