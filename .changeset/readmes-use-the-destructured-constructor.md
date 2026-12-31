---
"@stone-js/realtime": patch
"@stone-js/cache": patch
"@stone-js/queue": patch
"@stone-js/event-bus": patch
"@stone-js/cloud-file": patch
"@stone-js/notifications": patch
"@stone-js/node-ws-adapter": patch
"@stone-js/aws-apigw-ws-adapter": patch
"@stone-js/use-react-native": patch
"@stone-js/resources": patch
"@stone-js/validation": patch
"@stone-js/auth": patch
"@stone-js/authz": patch
"@stone-js/rate-limit": patch
"@stone-js/telemetry": patch
---

docs: the examples inject services the way the container builds a class, and say what a handler decorator needs

The container builds a class by handing it itself, a proxy that resolves a service by the name it is asked for. The README examples of nine packages wrote `constructor (private readonly realtime) {}`, which keeps that proxy as `realtime`: the first call on it (`this.realtime.to(...)`, `this.queue.dispatch(...)`) threw a `ContainerError`. A class has to name what it needs by destructuring its first parameter, `constructor ({ realtime }: { realtime: Broadcaster }) { this.realtime = realtime }`, so the examples now do, in the READMEs and in the JSDoc of `@RealtimeGateway`, `@JobHandler`, `@ApiResource`, `@ValidationSchema`, `@Policy` and `@HealthCheck`. The `@stone-js/cache` example also defines the `compute` method it calls, and the `@stone-js/resources` example, which defined a resource from a function and threw `A resource schema must be runnable`, now defines it from a schema.

`@Validate`, `@Returns`, `@Protect`, `@Can` and `@Throttle` were documented as working in a single-handler application, a CLI command or the browser, without a router. They do not: each is read by a middleware registered on the router's middleware, so an application without a router has nothing that reads it, a body that breaks the schema reaches the handler, a hidden field leaves, a caller who is not authenticated or allowed reaches the handler, and a throttled handler is never throttled. The JSDoc and the README now say so. Nothing changes in how the code behaves.

Each README example is now read from disk by a behavior test of its package, compiled the way the build compiles it, and run on the real package.
