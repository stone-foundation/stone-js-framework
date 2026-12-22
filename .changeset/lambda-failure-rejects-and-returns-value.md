---
"@stone-js/aws-lambda-adapter": patch
---

fix(aws-lambda-adapter): a failed invocation fails, and what the handler returns reaches Lambda

Two defects made a function on the generic Lambda adapter lie to the platform.

**A handler that threw was reported as a success.** The adapter was meant to reject the invocation so that Lambda retries it, but the core catches what an event handler throws and turns it into a response before the adapter's own rethrow is reached. The invocation resolved with `{ statusCode: 500 }`, which Lambda counts as a success: an SQS message was deleted, an asynchronous invocation was not retried, and the dead-letter queue and the `onFailure` destination never saw the failure. The adapter now handles the error as it always did (hooks, error handlers, logging, `onTerminate`) and then rejects with the original error, for a handler that throws and for a failure before the handler runs alike.

**What the handler returned never reached Lambda.** The response of the adapter was always empty, so a queue consumer that answered `{ batchItemFailures: [...] }` told SQS nothing, and a function invoked directly returned `{}`. When the handler returns a plain object, its properties are now the Lambda response. A handler that returns nothing still answers with an empty response, and a value that is not a plain object (a string, a number, an array) is still not forwarded.

What changes for an application:

- A handler that throws now fails the invocation. An application that relied on the swallowed error, for instance one that reports its own failures through `batchItemFailures`, sets `rethrowOnError: false` and keeps the previous behavior: `@AwsLambda({ rethrowOnError: false })`, or `blueprint.set('stone.adapter.rethrowOnError', false)` in an `afterConfigure` hook. The option is part of the adapter configuration, so it is `stone.adapter.rethrowOnError`, not a key under another `stone`. It is now typed on `AwsLambdaAdapterAdapterConfig` and documented in the README.
- An application behind API Gateway or a function URL through this generic adapter, rather than `@stone-js/aws-lambda-http-adapter`, now gets Lambda's own error response for a failed invocation instead of the adapter's `{ statusCode: 500 }` body. Use the HTTP adapter for HTTP traffic.

The new tests run a real application on the real adapter and kernel with real SQS events and compare what the Lambda runtime receives: a rejection or a value. Every snippet of the README is exercised by a test too.
