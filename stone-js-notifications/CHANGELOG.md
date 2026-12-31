# @stone-js/notifications

## 0.8.21

### Patch Changes

- 226a24b: fix(notifications): two notices for one event fail at startup instead of one silently winning

  A notice that names a domain event (`@Notice({ on })`) is subscribed to that key of the key router, which keeps one handler per key. Two different notices naming the same event therefore registered two handlers for one key, and the last one replaced the first. The application booted, the event arrived, and only the second notice was delivered. The first never ran, and nothing said so.

  This is a mistake in the configuration, and it is now refused when the application starts. The error is a `NotificationConfigurationError` that names the event and every notice that claims it, by name and by class, and says what to do instead:

  - Telling several people, or using several channels, is one notice. `recipients(event)` can answer several people, `notify(event, { recipient })` returns a body per channel, and the notice's `channels` lists them.
  - Otherwise each notice gets its own event.

  The same notice declared twice, for instance by its decorator and again with `defineNotice` in configuration, is one notice and is let through. The generic key routing of `@stone-js/router` is unchanged: there, the last handler registered for a key wins on purpose, which is how a key is overridden.

  An application that declared two notices for the same event, and did not notice that only one of them ran, now has to merge them or give them distinct events. The README and the `on` option document the rule.

  The new tests boot real applications with `createTestApp` (the kernel, the key router and this module) and drive them with events: two notices for one event refuse to start whichever way they were declared, two notices for two events and a notice declared twice start, and one notice reaches several people through several channels.

- 8326e5c: fix(notifications): a notice reaches its event, the delivery job runs, and the in-app channel finds realtime

  Three things this module declares were resolved by another module, and none of them could be built. Each one failed on the first event of a real application.

  - **`@Notice({ on })` never received its event.** The notice was subscribed with an anonymous factory pushed on `stone.keyRouting.handlers`, an array for classes carrying `@OnKey` methods. The key router builds each entry with `container.make(module)`, and nothing had bound the factory, so the first event failed with `Failed to resolve a binding with a key of [Function: module]`. The subscription is now a class per notice, declared as a service (alias `noticeSubscription:<name>`) and routed from `stone.keyRouting.definitions`, the shape the router resolves. It also works whichever of the key router and the notifications is registered first.
  - **The delivery job could not run.** With `@stone-js/queue` enabled, the first event failed with `Failed to resolve a binding with a key of [Function: DeliverNotification]`: the queue builds its handlers when its provider registers, and the class was never bound. Binding the class was not enough, because its constructor asks for `notifier`, which this module's provider bound after the queue's provider had already asked when the blueprints were listed in that order. The blueprint now declares the job (aliased by its job name) and the notifier (`notifier`) on `stone.services`, which are bound before any provider runs. The provider no longer binds the notifier itself.
  - **The `in-app` channel never found the broadcaster.** It looked for a service named `broadcaster`, and `@stone-js/realtime` binds its default broadcaster as `realtime`, so the channel answered `The in-app channel needs a realtime broadcaster` with realtime enabled. It now reads `realtime`.

  An application that uses `@Notice` with `on`, delivers notifications through `@stone-js/queue`, or uses the `in-app` channel should update. A notice that names an event still needs the key router enabled (`@KeyRouting()`, or `@BusListener()` from `@stone-js/event-bus`) for the event to reach it.

  The new tests boot real applications with `createTestApp` (the kernel, the key router, the queue, realtime and this module), publish an event, run a worker and read what a recorded channel and an open tab received. The existing tests of this package built their handlers by hand, which is why none of this was seen. The package now has `@stone-js/testing` as a development dependency.

- 916f792: docs: the examples in the READMEs and in the JSDoc inject services the way the container does

  A class the container builds receives the container, one object, and takes what it needs from it by name. The READMEs of cache, cloud-file, event-bus, queue, realtime, notifications, node-ws-adapter, aws-apigw-ws-adapter and use-react-native, and the JSDoc of `@JobHandler`, `@RealtimeGateway`, `@Policy`, `@HealthCheck`, `@ValidationSchema` and `@ApiResource`, wrote `constructor (private readonly cache) {}` instead. A parameter property binds the whole container to `this.cache`, so every method the example then called (`remember`, `put`, `emit`, `dispatch`, `to`, `notify`, `find`) was looked up in the container as a binding and failed with `Failed to resolve a binding with a key of type string with a value of 'remember' from the service container.` An assistant copies what a README shows, so the mistake was copied with it. The examples now read `constructor ({ cache }) { this.cache = cache }`, the form the starters, `@stone-js/i18n` and the documentation use.

  Each corrected example was run in a real application booted with `createTestApp` (the injected service answers; the old form throws the error above), including a gateway reached through the key router, a job handler fed by the worker, and a notice, a channel and a notifier built from their own dependencies.

  Four other examples did not work either, and are corrected:

  - **event-bus**: `emit(..., { targets: ['local', 'cloud'] })` threw `No event-bus connection registered under "cloud"`. A target is the name of a connection, and `@EventBus({ driver: 'eventbridge' })` names its connection after its driver, so the target is `'eventbridge'`.
  - **edge-adapter**: `serveCloudflare(Application)` booted an application with no handler and answered `500`. The helper takes its options: `serveCloudflare({ modules: [Application] })`.
  - **notifications**: the notice examples passed `{ lng: locale }` to `i18n.t`. The one-off locale option of the translator is `locale` (`lng` only worked by falling through to the translation engine).
  - **rate-limit**: `event.getUser()?.userId` does not compile on a typed event, because `getUser` is generic and defaults to `undefined`. The example now says `event.getUser<{ userId: string }>()`.

  The `@ApiResource` and `Resource` examples also pass what the container hands them to `super(dependencies)`. Calling `super()` with nothing left the resource with its own contract checker, whatever `contractChecker` the application had bound.

  No code changes.

- 5771a10: docs: the examples inject services the way the container builds a class, and say what a handler decorator needs

  The container builds a class by handing it itself, a proxy that resolves a service by the name it is asked for. The README examples of nine packages wrote `constructor (private readonly realtime) {}`, which keeps that proxy as `realtime`: the first call on it (`this.realtime.to(...)`, `this.queue.dispatch(...)`) threw a `ContainerError`. A class has to name what it needs by destructuring its first parameter, `constructor ({ realtime }: { realtime: Broadcaster }) { this.realtime = realtime }`, so the examples now do, in the READMEs and in the JSDoc of `@RealtimeGateway`, `@JobHandler`, `@ApiResource`, `@ValidationSchema`, `@Policy` and `@HealthCheck`. The `@stone-js/cache` example also defines the `compute` method it calls, and the `@stone-js/resources` example, which defined a resource from a function and threw `A resource schema must be runnable`, now defines it from a schema.

  `@Validate`, `@Returns`, `@Protect`, `@Can` and `@Throttle` were documented as working in a single-handler application, a CLI command or the browser, without a router. They do not: each is read by a middleware registered on the router's middleware, so an application without a router has nothing that reads it, a body that breaks the schema reaches the handler, a hidden field leaves, a caller who is not authenticated or allowed reaches the handler, and a throttled handler is never throttled. The JSDoc and the README now say so. Nothing changes in how the code behaves.

  Each README example is now read from disk by a behavior test of its package, compiled the way the build compiles it, and run on the real package.

- Updated dependencies [800d94a]
- Updated dependencies [a15b7e7]
- Updated dependencies [91cfdeb]
- Updated dependencies [b3675c0]
- Updated dependencies [253cf8f]
- Updated dependencies [bde91f6]
- Updated dependencies [ca09000]
- Updated dependencies [f848bc9]
- Updated dependencies [37476e8]
- Updated dependencies [2e74069]
- Updated dependencies [541a050]
- Updated dependencies [73fd240]
- Updated dependencies [916f792]
- Updated dependencies [5771a10]
- Updated dependencies [de35793]
- Updated dependencies [4413b4e]
- Updated dependencies [2f4aee4]
- Updated dependencies [3606b86]
- Updated dependencies [e57d8bb]
- Updated dependencies [f49e091]
- Updated dependencies [fd3d5c0]
  - @stone-js/core@0.8.21
  - @stone-js/config@0.8.21
  - @stone-js/i18n@0.8.21
  - @stone-js/queue@0.8.21
  - @stone-js/realtime@0.8.21

## 0.8.20

### Patch Changes

- 998a38c: fix(deps): the dependencies that shipped with known advisories are raised

  Advisories have been published against versions that the packages and the lockfiles pinned. The ones
  that reach an application or a developer's machine through a published package are fixed here.

  - **`@stone-js/cli`**: `simple-git` 3 to 4 (critical: the unsafe-operation guard did not block every
    way of running a command through Git configuration), `vite` to 6.4.6 (critical: the development
    server could be reached over the network and made to run code), `cross-spawn` to 7.1.1 and `glob`
    to 15. `simple-git` 4 no longer has a default export, so the CLI imports `{ simpleGit }`; the
    scaffolder is now tested against a real `git`, not a stub that would accept any export.
  - **`@stone-js/aws-lambda-http-adapter`, `gcp-cloud-functions-http-adapter`, `node-http-adapter`,
    `tencent-scf-http-adapter`**: `proxy-addr` to 2.0.8 (critical: an IPv4-mapped IPv6 address let a
    client spoof the address the application trusts).
  - **`@stone-js/use-react`**: `vite` 6.4.6, `browserslist` 4.28.7 and `glob` 15.
  - **`@stone-js/i18n`**: `i18next` 25 to 26.3.4 (prototype corruption in `deepExtend`) and `glob` 15.
    i18next 26 removed `initImmediate` and `showSupportNotice`; the manager asks for `initAsync: false`
    and no longer needs the notice option. The instance is still ready and silent when `create()`
    returns.
  - **`@stone-js/notifications`**: the development dependency moves to `nodemailer` 10.1.4. The peer
    range accepts `^9.1.1 || ^10.1.4`: nodemailer 10 needs Node 20, and the package still supports
    Node 18. The nodemailer 9 line has no fix for several advisories, so an application that can run
    Node 20 should use 10. The tests now talk to the real library over a socket.
  - **`@stone-js/mcp-dev`**: `@modelcontextprotocol/sdk` 1.32 (six advisories: tasks not tied to their
    session, an unbounded request, bearer tokens accepted from another issuer, credentials sent to an
    unverified server) and `zod` 4. A tool's `inputSchema` is typed `ZodRawShapeCompat`, so a shape
    written with Zod 3 or Zod 4 is accepted.
  - **`@stone-js/filesystem`**, **`@stone-js/create`**, **`@stone-js/use-react-native`**: `glob` 15 and
    `cross-spawn` 7.1.1.

  The test toolchain moves to Vitest 4, whose `tinypool` replaces a version with a critical
  prototype-pollution flaw. Transitive packages without a patched release in their own major are raised
  through `pnpm.overrides`.

  TypeDoc accepts TypeScript up to 6.0. The website and the scaffolder declared none, so pnpm installed
  the latest one for their peers, 7.0.2, and the website build failed on `ts.SyntaxKind`. Both now
  declare `^5.9.3`.

- Updated dependencies [998a38c]
  - @stone-js/i18n@0.8.20
  - @stone-js/queue@0.8.20
  - @stone-js/core@0.8.20
  - @stone-js/config@0.8.20
  - @stone-js/realtime@0.8.20

## 0.8.19

### Patch Changes

- 6f4f908: fix: `@NotificationChannel` and `@JobHandler` compile again

  Both decorators failed with `TS2693: only refers to a type, but is being used as a value` for **every** TypeScript consumer, while working perfectly in JavaScript. The documentation teaches both, with the exact code.

  The cause is one line of the build. Each package's public entry point is a barrel of `export *` lines, and in these two a decorator shared its name with a type declared in another file: `NotificationChannel` was also the channel port, `JobHandler` was also the handler shape. Two star exports offering one name make the export **ambiguous** (`TS2308`), so TypeScript keeps neither, the name leaves the public types, and the JavaScript bundle keeps exporting the function. Green tests, green build, an API nobody could call.

  It cannot be repaired from the barrel. Re-exporting both halves explicitly resolves the value and loses the type, and merging them needs both declarations in one file, which a barrel of re-exports is not. So the name is freed at the source, and the decorators keep the name the documentation teaches:

  - `@stone-js/notifications`: the channel port is now **`Channel`** (was `NotificationChannel`). `NotificationChannelFactory` is unchanged and returns `Channel`.
  - `@stone-js/queue`: the handler shape is now **`JobHandlerType`** (was `JobHandler`). `JobHandlerMeta` and `JobHandlerOptions` are unchanged.

  **This renames two exported types.** An application that annotated against them changes the import; one that used the decorators gains a compiler that accepts them. Nothing changes at runtime, in either direction.

  Two guards so the class cannot come back. The build now **fails** when two declarations reaching a public entry point share a name, naming both files, because a name that silently leaves the public types is exactly what shipped here; the dual browser/server builds are unaffected, since those trees are already kept off the barrel. And both packages gain a type-level test compiled against their built declarations, using the decorator the way the documentation writes it. Verified against the published 0.8.18 types: the new tests reproduce `TS2693` there, and pass on this build.

- Updated dependencies [6b76c36]
- Updated dependencies [cb52a51]
- Updated dependencies [6f4f908]
- Updated dependencies [a33d072]
  - @stone-js/core@0.8.19
  - @stone-js/queue@0.8.19
  - @stone-js/realtime@0.8.19
  - @stone-js/i18n@0.8.19
  - @stone-js/config@0.8.19

## 0.8.18

### Patch Changes

- @stone-js/queue@0.8.18
- @stone-js/core@0.8.18
- @stone-js/config@0.8.18
- @stone-js/realtime@0.8.18
- @stone-js/i18n@0.8.18

## 0.8.17

### Patch Changes

- 07b3cc9: fix: the security audit follows the lockfiles, and a few smells go with it

  A vulnerable transitive `uuid` sat in the monorepo starter, seen by Dependabot and by nothing else. Two separate holes let it, and both are measured rather than assumed.

  **The audit only looked at the root.** A starter with its own lockfile resolves independently: the root's `pnpm.overrides` never reached it, so the `uuid@<11.1.1` pin that protects every other package did nothing there. The audit now follows the **lockfiles** rather than the workspace, through `scripts/audit-lockfiles.mjs`, and CI runs the same script as `pnpm run audit:ci` so the two cannot drift. Verified by pointing it at the vulnerable lockfile: it fails and names the path, `apps__mobile>expo>@expo/config-plugins>xcode>uuid`.

  **The threshold was above the advisory.** `pnpm audit` classifies this one `moderate`, so a gate at `high` would never have stopped it, wherever it ran. Measured before changing it: the repository is clean at `low`, so `moderate` costs nothing today and catches the class that got through.

  Nothing local ran the audit either, so there is now a `pre-push` hook for it alone, seconds against the registry, and a `pnpm run verify` that bundles the whole pre-push gauntlet for when you want all of it.

  Also, twelve reported smells, each a real one. Four object literals used as default parameters, rebuilt on every call and now named values. `String(value)` on an `unknown` in two places, where an object would have landed as `[object Object]` in a message somebody reads or in a URL that matches no route: both now leave the placeholder, visibly unfinished. A nested template literal, a nested ternary, two verbose character classes, and an import that existed only to be re-exported.

- 31e3b2e: feat: one declaration reaches a person wherever they are

  `@stone-js/notifications` reaches someone by email, on an open tab, or through a channel you wrote, from one call:

  ```ts
  await notifier.notify(guardianId, "guardianship.consent_needed", { child });
  ```

  **Decide now, deliver later.** A request resolves who the person is, chooses the channels and dispatches a job; a worker performs the delivery, running the same code the inline path runs so a retry means exactly what the first attempt meant. Reaching a mail provider takes as long as it takes, and a request that waits for one times out on the endpoint the user is watching. Without a queue, delivery happens in the request, which is right for development and says so when it was not what you asked for.

  **A template key, never a rendered body.** What is not copied does not have to be erased, and a message queued before a translation was fixed goes out fixed. Keys are looked up in `@stone-js/i18n` under `<key>.subject` and `<key>.body`, in the **recipient's** locale, never the request's: a French-speaking guardian invited by an English-speaking member of staff reads French. A missing translation renders its key rather than an empty string, because an empty subject looks like a broken mail client and gets ignored for months.

  Three channels ship. `log` is the zero-config default: it writes the message where you write everything else, reaches nobody, and says so on first use, because a default that quietly sent real mail would send it from the first test run. `in-app` broadcasts on the recipient's own realtime channel, which is the half that makes this a module rather than a mail client wrapped in a service: one `notify()` reaches the mailbox and the tab, and the application wires neither to the other. `smtp` sends mail through `nodemailer`, over SMTP rather than a provider's API, so one channel reaches all of them without this package choosing a vendor for you.

  `sms` and `push` are deliberately not shipped: a channel that picked a vendor would be wrong for everyone who chose a different one. Register yours with `channels: [{ name, factory }]`, or as a class with `@NotificationChannel('sms')`, and it is a channel like any other.

  A channel **returns** an outcome rather than throwing, and the outcome says whether another attempt could work: a provider being down is retryable, an address that does not exist never will be, and retrying that forever is how a queue fills with work that cannot succeed. A channel that throws anyway is treated as retryable, since a throw is an adapter bug rather than a verdict; a setup mistake is reported as permanent so it is not retried into the ground.

  **What the module decides, and what it does not.** It decides who learns what, through which channel, and in which language. It never decides _whether_ to send: consent, preferences, quiet hours and audiences stay in the application, because the rules that matter there are about its own people. `notify()` also never throws at its caller, since a notification is almost always a side effect of something that already succeeded, and failing that operation because a provider was down would undo work that was correct.

  **A notice is a class, and the class is where the content lives.** `@Notice({ name, on, channels })` carries metadata only, with an imperative `defineNotice` that says the same thing. There is no `content` option, deliberately: text in a decorator is text that cannot be translated, formatted, or read off the event. The class answers `notify(event, { locale, recipient })` and returns a body **per channel**, because a text message is not an email; a channel it says nothing about falls back to the declared template rather than sending an empty body. It is built through the container, so it asks for i18n, a repository, a URL signer.

  **And with `on`, nobody calls the notifier.** A module emits what happened, and the notice that named that event decides who learns about it. The notice subscribes through the light key router, the same one `@stone-js/event-bus` routes domain events through, so the emitting module imports nothing and is never reopened when a channel is added. A coupling that does not exist cannot become a cycle. Reacting to an event makes `recipients(event)` required, because the event carries the account and only the notice knows which field that is: guessing would send to the wrong person.

  Three more things modern applications actually need. **Deduplication**, the most common production failure of any notification system: name an occurrence, through `dedupe` on the call or `dedupe(event)` on the notice, and the repeat is dropped. Keys are claimed atomically in `@stone-js/cache`, so the store is the one the application already chose; without it, deduplication does not happen and says so once. **Announcement**: each delivery emits `notification.delivered` or `notification.failed` on the bus, carrying the notice, the channel, the outcome and the recipient's id but never their address, so an application keeps the delivery ledger it wants without this module owning one. **A preview** that renders exactly what delivery would render, per channel, sending nothing, and a `delay` the queue defers, because a timer held in a process a cold start can end is not a reminder.

- Updated dependencies [07b3cc9]
  - @stone-js/core@0.8.17
  - @stone-js/i18n@0.8.17
  - @stone-js/queue@0.8.17
  - @stone-js/realtime@0.8.17
  - @stone-js/config@0.8.17
