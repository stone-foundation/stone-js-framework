---
"@stone-js/telemetry": patch
"@stone-js/http-core": patch
"@stone-js/node-http-adapter": patch
"@stone-js/aws-lambda-http-adapter": patch
"@stone-js/tencent-scf-http-adapter": patch
"@stone-js/gcp-cloud-functions-http-adapter": patch
---

feat(telemetry,http-core,node-http-adapter): safer defaults for three keys

**The telemetry service name is the application's.** `stone.telemetry.serviceName` fell back to a fixed word, so every application reported itself as `stone-app`. It now falls back to `stone.name`, and a name set on the telemetry key still wins.

**The method override is opt-in.** A form that carries `$method$` (or a request with `X-HTTP-Method-Override`) could change the method of a request on Node, AWS Lambda, Tencent SCF and Cloud Functions, because `stone.http.allowMethodOverride` defaulted to `true`. It defaults to `false`: an application that serves HTML forms turns it on, and one that does not no longer has a way to turn a `POST` into a `DELETE` without having decided so.

**A client error says which error it is.** The default JSON error body was `{ error }`. For a `4xx` it is now `{ error, code }` when the error carries a non-empty string `code` (`E_VALIDATION`, `E_AUTH_REQUIRED`, ...), so a client can branch on the code instead of parsing a message. The field is additive, and a `5xx` never exposes a code.

### Breaking

- Before: `stone.http.allowMethodOverride` defaulted to `true`. After: it defaults to `false`; set `stone.http.allowMethodOverride: true` to keep honouring `$method$` and `X-HTTP-Method-Override`.
- Before: `stone.telemetry.serviceName` defaulted to `stone-app`. After: it defaults to `stone.name`, so a dashboard that grouped on the old name has to follow the application name or set the key.
