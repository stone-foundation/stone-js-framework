---
"@stone-js/azure-functions-adapter": patch
"@stone-js/gcp-cloud-functions-adapter": patch
"@stone-js/tencent-scf-adapter": patch
"@stone-js/alibaba-fc-adapter": patch
---

fix(azure-functions-adapter, gcp-cloud-functions-adapter, tencent-scf-adapter, alibaba-fc-adapter): a failed invocation fails, and what the handler returns reaches the platform

The four generic FaaS adapters shared two defects with the generic AWS Lambda adapter, and a test per adapter now shows each of them.

**A handler that threw was reported as a success.** Each adapter was meant to reject the invocation so that the platform applies its retry and dead-letter policy, but the core catches what an event handler throws and turns it into a response before the adapter's own rethrow is reached. The invocation resolved with `{ statusCode: 500 }`, which the platform counts as a success: the message or event was acknowledged, and nothing was retried or dead-lettered. Each adapter now handles the error as it always did (hooks, error handlers, logging, `onTerminate`) and then rejects with the original error, for a handler that throws and for a failure before the handler runs alike.

**What the handler returned never reached the platform** (Azure Functions, Tencent SCF and Alibaba FC). The response of the adapter was always empty, so an Azure function whose output binding takes the return value, and a function invoked directly on SCF or FC, got `{}`. When the handler returns a plain object, its properties are now the response. A handler that returns nothing still answers with an empty response, and a value that is not a plain object (a string, a number, an array) is still not forwarded. GCP Cloud Functions is not changed on this point: the Functions Framework does not use the return value of an event trigger, and forwarding it would only put the handler's data in a response body nobody reads.

What changes for an application:

- A handler that throws now fails the invocation. An application that relied on the swallowed error sets `rethrowOnError: false` and keeps the previous behavior: `@AzureFunctions({ rethrowOnError: false })` (or `@GcpCloudFunctions`, `@TencentScf`, `@AlibabaFc`), or `blueprint.set('stone.adapter.rethrowOnError', false)` in an `afterConfigure` hook. The option is part of the adapter configuration, so it is `stone.adapter.rethrowOnError`, not a key under another `stone`. It is now typed on each `<Platform>AdapterAdapterConfig` and documented in each README, whose "Failures and retries" section named the option without saying where it goes.
- A function that returns an object on Azure Functions, Tencent SCF or Alibaba FC now gets it back from the platform.

The new tests run a real application on the real adapter and kernel with events shaped like the platform's own (a Queue Storage message, a Pub/Sub CloudEvent, a Timer trigger) and compare what the platform would receive: a rejection or a value. Every snippet added to a README is exercised by a test too.
