---
"@stone-js/http-core": patch
"@stone-js/node-http-adapter": patch
---

fix(http): request limits are enforced, a multipart request is no longer dropped, and bad requests answer 4xx

Behaviour change: configured request limits now apply, a multipart request that nothing parses answers `415`, and three errors answer 4xx instead of `500`.

Four things were wrong with how an HTTP application received a request, and none of them said so.

`stone.http.limits` did nothing. `RequestLimitsMiddleware` existed and was documented, but no blueprint registered it, so `maxHeaders` and `maxCookies` were never read and a request with a hundred cookies answered `200`. The HTTP blueprint now registers it first in `stone.kernel.middleware`, which every HTTP adapter starts from, and a request beyond a limit answers `431`. The defaults of the blueprint now apply: 100 headers and 50 cookies, `0` to disable a check. An event that is not an HTTP one passes through untouched, so an application that also runs a console adapter is not affected.

A multipart request received by the Node HTTP adapter answered `200` with an empty body. Parsing it is opt-in through `MetaFilesEventMiddleware`, because a parsed file is written to a temporary file that stays on disk until the application moves or deletes it, and nothing removed it. The body middleware left the request alone and nothing else read it, so the upload was lost without a word. It is now refused with `415` and a message that names `MetaFilesEventMiddleware` and the limits to set. A request that something upstream has already read, an Express-style parser in `serverMiddleware` for instance, is left alone. Enabling the parser by default is not done in this change: it needs the temporary files cleaned up after the request first.

An upload limit written as a string, `fileSize: '1kb'`, was not read and lifted the limit: the value the application wrote was handed to the parser as it was, and the parser takes only numbers. The same went for a count written as a string, as an environment variable provides it. Sizes are now read as a number of bytes or as `'1kb'`, `'2mb'`, `'1.5gb'` (any case, units `b`, `kb`, `mb`, `gb`), counts as numbers or numeric strings, and a value that cannot be read stops the Node HTTP adapter at startup with an error that names the key, instead of running without the limit. The AWS Lambda, GCP and Tencent adapters read the same limits through the same function. A form field longer than `fieldSize` is now refused, where it used to be silently truncated, and the defaults of the upload limits are written in the blueprint (`stone.http.files.upload.limits`).

An untrusted host, a cookie whose signature does not verify, and an upload beyond a limit all answered `500`, which tells monitoring that the server failed when the client did something wrong. The Node HTTP adapter's error handler read the status only off the cause of an error. It now reads the status the error declares, the way `BadRequestError` does (declared by this change, as `statusCode = 400`), and `CookieError` carries an optional status that a forged signature sets to `400`. Answers: untrusted or invalid host `400`, forged cookie signature `400`, upload beyond a limit `413` (too many files, fields or parts included). Other cookie errors, such as signing with a weak secret, are still `500`.

Two smaller fixes in the upload parser. The options it was given, the blueprint's own object, were rewritten in place on every call. And once an upload had failed, a file that arrived later in the same request was still written to disk and never removed, as was a file whose stream had not finished opening when the failure was seen.

New exports: `resolveUploadLimits`, `MetaRequestLimitsMiddleware` and the `CookieErrorOptions` type.
