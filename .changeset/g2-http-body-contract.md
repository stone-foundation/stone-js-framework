---
"@stone-js/http-core": patch
"@stone-js/node-http-adapter": patch
"@stone-js/aws-lambda-http-adapter": patch
"@stone-js/tencent-scf-http-adapter": patch
"@stone-js/gcp-cloud-functions-http-adapter": patch
"@stone-js/fetch-adapter": patch
"@stone-js/azure-functions-http-adapter": patch
"@stone-js/alibaba-fc-http-adapter": patch
---

feat(http-core): one request body contract for every HTTP adapter

The same request gave a different `event.body` on each platform: a form was nested on Node and flat elsewhere, a `+json` type was an object on one adapter and a string on another, a malformed JSON body answered `400` on Node and reached the handler as `{}` on Fetch, and Cloud Functions took whatever the Functions Framework had made of the body. The rule is now written once, in `@stone-js/http-core` (`requestBodyKind`, `parseRequestBody`), and the seven HTTP adapters read a body through it:

| Content-Type | `event.body` |
|---|---|
| `application/json` and any `+json` | the object or array. Invalid JSON, a scalar (`5`, `"text"`) or a key that would poison a prototype (`__proto__`) is a `400`, and the message never quotes the body |
| `application/x-www-form-urlencoded` | a plain object, one key per field name; a name that comes twice gives an array; `__proto__` is dropped |
| `text/*` | a string |
| `application/octet-stream` | the bytes |
| anything else, or an empty body | `{}` |

A charset nothing can decode is a `415`, and a body beyond `stone.http.body.limit` is a `413`. `stone.http.body.defaultCharset` now applies when the request declares no charset (the charset was read as the fallback of nothing). A body that is not UTF-8 text is handed over as bytes rather than decoded wrongly.

On Cloud Functions the adapter reads the bytes the Functions Framework kept on `rawBody`, with the same limit, and refuses a `multipart/form-data` body with a `415` unless `MetaFilesEventMiddleware` is registered, instead of handing the handler an empty object. Fetch, Azure and Alibaba have no upload parser: a multipart body stays `{}`, with the bytes on `event.metadata.rawBody`.

### Breaking

- Before: on Node, and on Cloud Functions when it reads the stream, a urlencoded body was parsed by `qs`, so `user[name]=ada` gave `{ user: { name: 'ada' } }`. After: names are not paths, it gives `{ 'user[name]': 'ada' }`; send a nested shape as JSON.
- Before: on AWS Lambda and Tencent SCF a urlencoded body was a `URLSearchParams` instance. After: a plain object (`event.getBody()` reads fields by name, and a repeated name gives an array).
- Before: on Fetch, Azure and Alibaba a body that was not valid JSON reached the handler as `{}` with the text on `event.metadata.rawBody`, a JSON scalar was wrapped (`5` gave `{ value: 5 }`), a repeated form name kept its last value and a `text/*` body gave `{}`. After: a malformed body or a scalar is answered `400 Bad Request` before the handler runs, a repeated form name gives an array and `text/*` is the string.
- Before: on Cloud Functions, whatever the Functions Framework made of the body was the body (a `+json` type was a string), a body above `stone.http.body.limit` was read whole, and a multipart body with no files middleware gave `{}`. After: the bytes the framework kept are read by the rule above, a body above the limit is a `413`, and a multipart body is a `415` that names `MetaFilesEventMiddleware`.
- Before: `getCharset(...)` returned `undefined` for a `Content-Type` that names no charset, whatever fallback it was given. After: it returns the fallback, so `stone.http.body.defaultCharset` applies.
