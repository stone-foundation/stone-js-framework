---
"@stone-js/alibaba-fc-adapter": patch
"@stone-js/alibaba-fc-http-adapter": patch
"@stone-js/auth": patch
"@stone-js/authz": patch
"@stone-js/aws-apigw-ws-adapter": patch
"@stone-js/aws-lambda-adapter": patch
"@stone-js/aws-lambda-http-adapter": patch
"@stone-js/azure-functions-adapter": patch
"@stone-js/azure-functions-http-adapter": patch
"@stone-js/blog-starters": patch
"@stone-js/browser-adapter": patch
"@stone-js/browser-core": patch
"@stone-js/cache": patch
"@stone-js/cli": patch
"@stone-js/cloud-file": patch
"@stone-js/config-source": patch
"@stone-js/config": patch
"@stone-js/core": patch
"@stone-js/edge-adapter": patch
"@stone-js/env": patch
"@stone-js/event-bus": patch
"@stone-js/fetch-adapter": patch
"@stone-js/filesystem": patch
"@stone-js/gcp-cloud-functions-adapter": patch
"@stone-js/gcp-cloud-functions-http-adapter": patch
"@stone-js/http-core": patch
"@stone-js/i18n": patch
"@stone-js/mcp-dev": patch
"@stone-js/mcp": patch
"@stone-js/node-cli-adapter": patch
"@stone-js/node-http-adapter": patch
"@stone-js/node-ws-adapter": patch
"@stone-js/notifications": patch
"@stone-js/openapi": patch
"@stone-js/pipeline": patch
"@stone-js/queue": patch
"@stone-js/rate-limit": patch
"@stone-js/react-native-adapter": patch
"@stone-js/realtime": patch
"@stone-js/resources": patch
"@stone-js/router": patch
"@stone-js/service-container": patch
"@stone-js/starters": patch
"@stone-js/store": patch
"@stone-js/telemetry": patch
"@stone-js/tencent-scf-adapter": patch
"@stone-js/tencent-scf-http-adapter": patch
"@stone-js/testing": patch
"@stone-js/use-react-core": patch
"@stone-js/use-react-native": patch
"@stone-js/use-react": patch
"@stone-js/use-view": patch
"@stone-js/validation": patch
"@stone-js/create": patch
---

chore: every package declares engines.node >= 22.24.0, the version the project is tested on

Most packages said `>=18.17.0`, four said `>=20`, one said nothing, while the whole workspace is built and tested on Node 22.24.0 (`.nvmrc`). A package now declares the floor it is tested on, `>=22.24.0`, so a package manager warns (or refuses, with `engine-strict`) on a runtime the code was never run on, and the README badge, the contributing guide and the install page say the same. A guard (`scripts/engines-floor.test.mjs`, part of `pnpm run verify`) fails when a package declares another floor, or none.

### Breaking

- Before: `"engines": { "node": ">=18.17.0" }` (or `>=20.0.0`, `>=20.11.0`, or no `engines`). After: `"engines": { "node": ">=22.24.0" }` on every package; an application that installs the packages on an older Node gets the engine warning, and an error under `engine-strict`.
