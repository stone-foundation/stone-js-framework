---
"@stone-js/service-container": patch
---

fix(service-container): a resolution failure keeps its cause and names the service that could not be built

When a service could not be built, the container threw a new `ContainerError` with the message of the original one and nothing else. The original error, its class and its stack were gone, so a constructor that failed for its own reasons (a refused connection, a bad option) reached the application as one more "Failed to resolve binding". Each level of dependency added the same words again, and none of them named the class whose constructor had asked for the key that was missing:

```
Failed to resolve binding: Failed to resolve binding: Failed to resolve a binding with a key of type string with a value of 'apnsClient' from the service container.
```

A forgotten registration therefore showed up as a 500 on every route that touched the service, and was found by reading the code.

Behaviour change (the text of the error).

- A `ContainerError` raised because a service could not be built now has a `cause`: the error the constructor or the factory threw, as it was thrown. Where it was not an `Error`, the message now says what was thrown instead of "undefined".
- The message names the service being built, one level per service, so the chain reads from the service that was asked for down to the key nobody registered:

```
Failed to resolve binding while building OrderService: Failed to resolve binding while building PushNotifier: Failed to resolve a binding with a key of type string with a value of 'apnsClient' from the service container.
```

A service bound with `autoBinding` is named after its class; one bound with `singleton` or `binding` is named after its key. `ContainerError` takes an optional third argument (`{ cause, consumer }`) and exposes `consumer`; a `Singleton` or a `Factory` created without a label fails with the same message as before. An application that matched on the old text of the message should match on `error.cause` or on the key instead.
