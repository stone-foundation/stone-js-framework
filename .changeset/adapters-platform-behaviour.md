---
"@stone-js/http-core": patch
"@stone-js/node-http-adapter": patch
"@stone-js/gcp-cloud-functions-http-adapter": patch
"@stone-js/fetch-adapter": patch
"@stone-js/azure-functions-http-adapter": patch
"@stone-js/alibaba-fc-http-adapter": patch
"@stone-js/aws-lambda-http-adapter": patch
"@stone-js/tencent-scf-http-adapter": patch
"@stone-js/node-cli-adapter": patch
"@stone-js/edge-adapter": patch
---

fix(adapters): each platform adapter now behaves on its platform as the Node adapter does

Ten defects found by running real requests through every adapter, each fixed with a behavioural test that fails on the previous code.

**Fetch adapter, 204 and 304 answered 500.** `new Response(body, { status: 204 })` throws for any body, and the adapter always passed one (an empty string). Every `DELETE` that answered `204` and every conditional `GET` that answered `304` became a `500`. A `204`, `205` or `304` now carries no body.

**`BinaryFileResponse` answered an empty 200 on Fetch, Azure and Alibaba.** Their response middleware serialized the response object (`JSON.stringify`), so the file was never read. They now send the file: as a stream on Fetch and Azure, and as a `Buffer` on Alibaba, whose `send` takes bytes only.

**`RawHttpResponseOptions.stream` could not be reached.** A handler that returned a Node `Readable` or a Web `ReadableStream` had it serialized to JSON. A stream is now sent as it is produced on Node, GCP and Fetch: `application/octet-stream` unless the handler set a type, no `Content-Length` or `ETag`, the source released when the client goes away, and a failure in the middle cuts the connection (the status line is already sent) instead of writing a second response. Platforms that cannot stream (AWS Lambda, Tencent SCF, Alibaba FC `send`) are unchanged.

**Node, a failing or hanging `onStop` hook blocked SIGTERM.** The grace period only started after the hooks. It now starts first, so the process exits after `shutdownGracePeriod` whatever a hook does; a hook that throws is logged and the following hooks still run; a second signal during the shutdown is ignored.

**AWS Lambda and Tencent SCF, repeated request headers were truncated.** With API Gateway v1 or an ALB, `multiValueHeaders` carries every value and `headers` only the last one, so two `Cookie` entries or a repeated header lost all but one. Both are read now (cookies joined with `; `, other headers with `, `). Writing several `Set-Cookie` already worked and is covered by a test.

**AWS Lambda and Tencent SCF, a multipart body with no parser answered 200 with `{}`.** The upload vanished without a word. It is now a `415` whose log line names `MetaFilesEventMiddleware` and `stone.http.files.upload.limits`; the 413 for a body beyond `stone.http.body.limit` now also logs the info line that says which key to raise. Both error handlers answer an error that is flagged `expose` with its message, as the Node adapter does.

**Node CLI adapter, `--version` printed `0.8.0`.** The default was a number written in the adapter. It is now the `version` of the nearest `package.json` above the entry script (symlinks are followed), or `unknown`. `stone.adapter.version` still wins.

**Edge adapter, a start-up that failed was cached forever.** `serveFetch` kept the rejected boot promise, so one failed cold start made every later request fail until the instance was recycled. A failed boot is forgotten and the next request boots again; a successful boot is still kept and concurrent requests share it.

**Fetch, Azure and Alibaba ignored `stone.http.body.limit`.** A 5 MB JSON was accepted and buffered. They now apply the key and its default (`100kb`) as the other HTTP adapters do: `413` before the handler runs, by `content-length` without reading, or as soon as the chunks read exceed the limit. A value that is not a size is an error rather than "no limit".

`@stone-js/http-core` adds `StreamContent` and `isStreamContent` (stream detection shared by the response and the adapters), `webResponseBody` (the Web response body, for Fetch and Azure), `BodyLimitError` and `resolveBodyLimit` (the body limit), and `readRawBody` / `normalizeWebRequest` take an optional limit.
