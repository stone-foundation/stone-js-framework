---
"@stone-js/http-core": patch
"@stone-js/node-http-adapter": patch
"@stone-js/gcp-cloud-functions-http-adapter": patch
"@stone-js/aws-lambda-http-adapter": patch
"@stone-js/tencent-scf-http-adapter": patch
"@stone-js/azure-functions-http-adapter": patch
"@stone-js/alibaba-fc-http-adapter": patch
"@stone-js/fetch-adapter": patch
---

fix(http): the status an adapter reads off an error is one rule, in http-core

Every HTTP adapter's error handler carried its own copy of the statement that turns a failure into a status, and the copies had drifted: the Node HTTP and Google Cloud Functions handlers read only `error.cause.status` while the others also read `error.statusCode`. A rule copied seven times is a fix that has to be made seven times, and one copy is always forgotten.

The rule now lives once, in `errorStatusCode(error, fallback = 500)` of `@stone-js/http-core`, and the Node HTTP, Google Cloud Functions, AWS Lambda, Tencent SCF, Azure Functions, Alibaba FC and Fetch error handlers all call it. The order is `error.statusCode`, then `error.cause.statusCode`, then `error.cause.status`, then the fallback.

One answer changes, and only for a claim that was never a status an error can have. The helper believes an integer from 400 to 599 and skips anything else: a `statusCode` of `200` on a failure answered success, and a number outside 100 to 999 made the platform throw from inside the handler that exists to not throw. Such a place is now skipped and the next one is read, so an error that declares `200` and whose cause declares `413` answers 413, and a lone `200` answers 500. A typed error (`BadRequestError`, `HttpError`, an error from a body parser) keeps its status.
