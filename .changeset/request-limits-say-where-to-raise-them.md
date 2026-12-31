---
"@stone-js/http-core": patch
"@stone-js/node-http-adapter": patch
---

feat(http): a refusal by a default request limit says which key raises it, and where it is documented

The request limits are defaults (`stone.http.limits.maxHeaders` 100, `maxCookies` 50, `stone.http.files.upload.limits.*`, `stone.http.body.limit`, and multipart refused unless `MetaFilesEventMiddleware` is installed). A request they refuse used to be answered 431, 413 or 415 with a short message and nothing in the log that told the operator which setting to raise. Each refusal now writes one line at the `info` level: what was refused, the limit and its value, the exact key, how to raise it (`blueprint.set(...)`, with a value that is double the current one) and the address of the documentation (`https://stonejs.dev/docs/adapters/node-http#request-limits`). Nothing of the request (no header, no cookie, no value) is written, and a request that passes writes nothing. The default `stone.logger.level` is `error`, so these lines show once the application logs at `info`; the page says so.

Node refuses a request with more than `maxHeadersCount` headers (or headers beyond `maxHeaderSize`) itself, before Stone.js sees it. With the defaults that is the case an application meets first, so the Node adapter now logs it too, through a `clientError` listener that answers exactly the bytes Node answers by default (431, 413, 408 or 400, nothing when the socket is gone or a response has begun). This refusal exists from Node 22.24.0, the floor of the framework.

No default, status code or response body changes. `@stone-js/http-core` exports `UploadLimitError` (an `HttpError`, still named `HttpError` for the error handlers, which also says which upload limit was crossed), `refusalNotice` and `limitRefusalNotice`. `RequestLimitsMiddleware`, `BodyEventMiddleware` and `FilesEventMiddleware` now declare `logger` in their constructor argument: the kernel and the adapter already provide it, and a subclass with its own constructor passes it on to `super`.

Also fixed: an upload that crossed a limit while a file was being written left an unhandled promise rejection (`ERR_STREAM_DESTROYED`) behind, from the cleanup of `getFilesUploads`. The cleanup now waits for the stream to close, the temporary files are still removed and the answer is still 413.
