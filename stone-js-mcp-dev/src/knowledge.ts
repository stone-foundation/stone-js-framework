import { BestPractice, Concept, Gap, KnowledgeBase, ModuleInfo } from './declarations'

/*
 * Everything below is served to a coding agent as the framework's own account of itself, so a line
 * here is a claim about the code, not a note. Each one was read against the source of the package it
 * describes (or run against the real kernel), and the tests keep the parts that can rot honest: every
 * published package is listed, no gap names a package that ships, and what is said about state between
 * events is proven on a real application.
 */

const concepts: Concept[] = [
  { id: 'continuum', title: 'Continuum Architecture', summary: 'An application is not an artefact but an act: Application = Domain × Context → Resolution. Stone.js IS the context: you write your domain once and the context applies to it at runtime. Focus on your domain during development; choose where to deploy at the end.' },
  { id: 'domain-vs-context', title: 'Domain vs Context', summary: 'The domain is your business logic (handlers, services). The context is the execution environment (HTTP, CLI, browser, edge, serverless functions, React Native, MCP). Stone.js owns the context so a single domain runs in any of them: backend, frontend and mobile.' },
  { id: 'blueprint', title: 'Blueprint (Setup)', summary: 'A single configuration manifest built once before any event, by introspecting decorators or via imperative meta-modules. All configuration lives under dotted `stone.*` keys.' },
  { id: 'kernel', title: 'Kernel (Initialization)', summary: 'Applies the container (an ephemeral per-event execution context) and the domain to the intention; runs middleware, hooks and error handlers. The micro-kernel depends only on pipeline, service-container and config.' },
  { id: 'adapter', title: 'Adapter (Integration)', summary: 'One package per platform. Captures raw causes, normalises them into intentions (IncomingEvent), and turns responses back into native effects. The adapter is launched once and lives as long as the process (the HTTP server, the function handler): it is the integration with the platform, not a place to keep application state.' },
  { id: 'ephemeral-context', title: 'Ephemeral per-event context, no state between events', summary: 'The kernel is built for every event with a fresh container, so nothing held by a service, a controller or the container survives to the next event, and a serverless cold start restarts everything. The framework keeps no state between events. State that must outlive an event belongs to a store or driver the application chooses (a database, Redis, a cache or queue driver). A memory driver is per process, so per container on serverless: it is not a shared cache or a shared limit.' },
  { id: 'two-paradigms', title: 'Two paradigms at parity', summary: 'Declarative (TC39 stage-3 decorators, Symbol.metadata) and imperative (define* helpers → meta-modules). Both are first-class and 1:1. Three forms everywhere: class, factory, function (the function form never receives the container).' },
  { id: 'service-container', title: 'Service container (DI)', summary: 'A Proxy-based container. A class resolved from it receives the container as its first constructor argument, and destructuring it (`constructor ({ logger, telemetry })`) resolves each name when the class is built. Register services as class or factory (`singleton` optional), never the function form for providers. The container lives for one event, so a singleton is a singleton of that event.' },
  { id: 'service-provider', title: 'Service provider', summary: 'Registers services/bindings into the container during kernel init. Modules contribute providers via their blueprint (`stone.providers`); nothing depends back on the core (micro-kernel).' },
  { id: 'middleware', title: 'Middleware & hooks', summary: 'A chain-of-responsibility pipeline (`@stone-js/pipeline`) wraps event handling: kernel middleware around every event, and the router\'s global middleware then a group\'s and a route\'s around the handler. A pipe with a higher `priority` runs first. Lifecycle hooks (onInit, onEvent, onTerminate, …) let modules observe the flow without coupling.' }
]

const modules: ModuleInfo[] = [
  { package: '@stone-js/pipeline', summary: 'Chain-of-responsibility primitive.', tier: 'primitive' },
  { package: '@stone-js/service-container', summary: 'Proxy-based dependency-injection container with destructuring injection.', tier: 'primitive' },
  { package: '@stone-js/config', summary: 'Dotted-key blueprint store.', tier: 'primitive' },
  { package: '@stone-js/core', summary: 'The micro-kernel: blueprint, kernel, adapter base, lifecycle.', tier: 'core' },
  { package: '@stone-js/http-core', summary: 'Runtime-agnostic HTTP primitives (events, responses, cookies).', tier: 'crosscutting' },
  { package: '@stone-js/router', summary: 'Universal router (node & browser).', tier: 'crosscutting' },
  { package: '@stone-js/env', summary: 'Environment variables and `.env` files, for Node and the browser.', tier: 'crosscutting' },
  { package: '@stone-js/filesystem', summary: 'Filesystem + file abstractions.', tier: 'crosscutting' },
  { package: '@stone-js/browser-core', summary: 'Browser-side primitives.', tier: 'crosscutting' },
  { package: '@stone-js/cache', summary: 'Cache with get/set/ttl/tags/remember on a store contract: memory and Redis drivers, `@Cache`/`@Cacheable` decorators.', tier: 'crosscutting' },
  { package: '@stone-js/cloud-file', summary: 'Cloud object-storage drivers (S3 and S3-compatible, Azure Blob, GCS) for the filesystem contract, with signed upload and download URLs.', tier: 'crosscutting' },
  { package: '@stone-js/config-source', summary: 'Configuration sources (env, json/yaml files, AWS SSM, Secrets Manager, HTTP/GitHub, KMS) merged into the blueprint before boot.', tier: 'crosscutting' },
  { package: '@stone-js/event-bus', summary: 'Emit domain events to local and/or cloud targets, and route incoming bus events to `@OnBusEvent` handlers (EventBridge driver).', tier: 'crosscutting' },
  { package: '@stone-js/i18n', summary: 'Localization and translation (i18next), translations read from `app/i18n/<lang>/`, same on backend and frontend.', tier: 'crosscutting' },
  { package: '@stone-js/notifications', summary: 'Notifications delivered out of band, one declaration for several channels (in-app, log and SMTP ship).', tier: 'crosscutting' },
  { package: '@stone-js/queue', summary: 'Background job queues: delay, retries and backoff, memory and Redis drivers, a worker, `@Queue`/`@JobHandler`.', tier: 'crosscutting' },
  { package: '@stone-js/rate-limit', summary: 'Rate limiting that throttles the subject rather than the address, with a memory or Redis driver.', tier: 'crosscutting' },
  { package: '@stone-js/realtime', summary: 'Realtime: one Broadcaster API for backend and frontend, channels and presence, memory and Redis fan-out.', tier: 'crosscutting' },
  { package: '@stone-js/node-http-adapter', summary: 'Node HTTP server adapter.', tier: 'adapter' },
  { package: '@stone-js/node-cli-adapter', summary: 'Node CLI adapter.', tier: 'adapter' },
  { package: '@stone-js/node-ws-adapter', summary: 'Node WebSocket adapter bridging sockets to `@stone-js/realtime`.', tier: 'adapter' },
  { package: '@stone-js/aws-lambda-adapter', summary: 'Generic AWS Lambda adapter (queues, events, schedulers, background jobs).', tier: 'adapter' },
  { package: '@stone-js/aws-lambda-http-adapter', summary: 'AWS Lambda HTTP (API GW v1/v2, ALB) adapter.', tier: 'adapter' },
  { package: '@stone-js/aws-apigw-ws-adapter', summary: 'AWS API Gateway WebSocket adapter for `@stone-js/realtime`.', tier: 'adapter' },
  { package: '@stone-js/azure-functions-adapter', summary: 'Generic Azure Functions adapter (Queue Storage, Service Bus, Event Grid, Event Hub, Timer, Blob).', tier: 'adapter' },
  { package: '@stone-js/azure-functions-http-adapter', summary: 'Azure Functions v4 HTTP adapter.', tier: 'adapter' },
  { package: '@stone-js/gcp-cloud-functions-adapter', summary: 'Generic GCP Cloud Functions adapter (Pub/Sub, Cloud Storage, Eventarc, schedulers).', tier: 'adapter' },
  { package: '@stone-js/gcp-cloud-functions-http-adapter', summary: 'GCP Cloud Functions HTTP adapter.', tier: 'adapter' },
  { package: '@stone-js/alibaba-fc-adapter', summary: 'Generic Alibaba Cloud Function Compute adapter (OSS, MNS, Timer, EventBridge).', tier: 'adapter' },
  { package: '@stone-js/alibaba-fc-http-adapter', summary: 'Alibaba Cloud Function Compute HTTP adapter.', tier: 'adapter' },
  { package: '@stone-js/tencent-scf-adapter', summary: 'Generic Tencent Cloud SCF adapter (COS, CMQ/TDMQ, Timer, CKafka).', tier: 'adapter' },
  { package: '@stone-js/tencent-scf-http-adapter', summary: 'Tencent Cloud SCF HTTP adapter.', tier: 'adapter' },
  { package: '@stone-js/browser-adapter', summary: 'Browser SPA adapter.', tier: 'adapter' },
  { package: '@stone-js/react-native-adapter', summary: 'React Native adapter: deep links, in-app navigation and app-state changes become Stone.js events.', tier: 'adapter' },
  { package: '@stone-js/fetch-adapter', summary: 'Web-standard (WinterCG) adapter: one build → Cloudflare/Deno/Bun/Vercel/Netlify edge.', tier: 'adapter' },
  { package: '@stone-js/edge-adapter', summary: 'Serve helpers for edge and JS runtimes (Cloudflare Workers, Vercel Edge, Netlify Edge, Deno, Bun) on top of the fetch adapter.', tier: 'adapter' },
  { package: '@stone-js/use-view', summary: 'Agnostic view-engine layer: page and head contracts, rendering modes, XSS-safe SSR snapshots.', tier: 'frontend' },
  { package: '@stone-js/use-react', summary: 'React view engine (CSR/SSR/SSG).', tier: 'frontend' },
  { package: '@stone-js/use-react-core', summary: 'The platform-independent half of the React integration: page and layout contracts, decorators, hooks, render orchestration shared by web and native.', tier: 'frontend' },
  { package: '@stone-js/use-react-native', summary: 'React Native renderer: your pages become native screens, same domain, routes and loaders.', tier: 'frontend' },
  { package: '@stone-js/store', summary: 'View-engine-agnostic universal store with SSR hydration.', tier: 'frontend' },
  { package: '@stone-js/telemetry', summary: 'Spans/counters/gauges via hooks + middleware, pluggable exporters (console by default).', tier: 'extension' },
  { package: '@stone-js/validation', summary: 'One schema (Zod or any Standard Schema) validated backend AND frontend.', tier: 'extension' },
  { package: '@stone-js/auth', summary: 'Edge-native, stateless JWT/OAuth (jose).', tier: 'extension' },
  { package: '@stone-js/authz', summary: 'Isomorphic RBAC+ABAC authorization (CASL).', tier: 'extension' },
  { package: '@stone-js/resources', summary: 'API resources: shape the exposed output, decoupled from controllers.', tier: 'extension' },
  { package: '@stone-js/openapi', summary: 'Derive an OpenAPI 3.1 contract from Zod schemas + routes, serve it, generate typed clients.', tier: 'extension' },
  { package: '@stone-js/mcp', summary: 'MCP as an application ability: your existing routes become tools an AI agent can call, through the chain that already protects them.', tier: 'extension' },
  { package: '@stone-js/testing', summary: 'Boot an app in-memory and dispatch events through the kernel.', tier: 'extension' },
  { package: '@stone-js/mcp-dev', summary: 'Serve the framework knowledge + your tools to a coding agent via `stone mcp` (MCP, stdio).', tier: 'tooling' },
  { package: '@stone-js/cli', summary: 'Build tooling (Rollup+Babel backend, Vite+Babel frontend, codegen).', tier: 'tooling' },
  { package: '@stone-js/create', summary: 'Scaffolder: npm create @stone-js.', tier: 'tooling' }
]

const bestPractices: BestPractice[] = [
  { rule: 'Decorators run with TC39 2023-11 semantics (Symbol.metadata); never use reflect-metadata. In a project with a tsconfig.json, keep `experimentalDecorators: true` there, as the starters do. Under plain Vitest, tell esbuild to emit 2023-11 (`esbuild: decoratorSemantics` from `@stone-js/testing/vitest`); `stone test` does it for you.', why: 'The decorator factories are typed with the legacy signatures, so the type checker needs that flag, while the build (Babel, `@babel/plugin-proposal-decorators` at version 2023-11) emits the runtime form. A runner that reads the same flag makes esbuild emit the legacy form, and the first decorated class fails with `Class decorators must be used with the 2023-11 decorators proposal`.' },
  { rule: 'Declare at least one adapter on the application (`@NodeHttp()`, `@NodeConsole()`, ...) and add its package. An adapter is mandatory: it is the context the domain runs in.', why: 'An application with no adapter stops at start with an `IntegrationError` ("No adapter resolver provided", or "No adapters provided" when none is registered). Stone.js is the context, and an adapter is how a platform reaches it.' },
  { rule: 'Declare with the paradigm the project already uses. Each declaration decorator has an imperative `define*` twin (`defineStoneApp`, `defineService`, `defineRoutes`, ...), and the class, factory and function forms work in both.', why: 'The two paradigms are meant to be equivalent, so a feature is reachable in either, and mixing them for the same concern makes a project harder to read.' },
  { rule: 'Configure everything via dotted stone.* keys on the blueprint.', why: 'One uniform, introspectable configuration surface.' },
  { rule: 'Expose class, factory and function forms; the function form never receives the container.', why: 'Two paradigms at parity, DI only where it makes sense.' },
  { rule: 'Keep no state between events: not in a service, a controller, a module variable or the container. What must outlive an event goes to a store or driver you choose (a database, Redis, a cache or queue driver).', why: 'The container is rebuilt for every event and the framework keeps nothing. A module variable lives only as long as one process, which on serverless is one warm container, so it is neither shared nor reliable. A memory driver is per process for the same reason.' },
  { rule: 'Take dependencies by destructuring the first constructor argument: `constructor ({ tasks })`, never `constructor (private readonly tasks)`.', why: 'The container passes a Proxy as the first argument; destructuring is what resolves each name from it.' },
  { rule: 'Read request data with the specific accessors: `getBody()`, `getParam()`, `getHeader()`, `getCookie()`, `getUser()`, `getMetadataValue()` and the `query` property. Do not use `event.get(key)` for anything security-relevant.', why: '`get(key)` looks in route params, then the body, then the query, then metadata, so a caller can supply the key you meant to read from a trusted place.' },
  { rule: 'Attach request-scoped state via setMetadataValue/getMetadataValue; the principal via setUserResolver.', why: 'The idiomatic per-event carriers.' },
  { rule: 'Test with `createTestApp` from `@stone-js/testing`: boot the real application and send real events (`app.send(makeIncomingHttpEvent({ ... }))`), then assert status, body and headers. Do not mock the framework\'s decorators.', why: 'A test that mocks them passes while the application answers 500.' },
  { rule: 'In a framework module, keep the core platform-agnostic (no window/process/fs); add platform drivers/adapters around it.', why: 'A single domain must run backend, frontend and mobile.' },
  { rule: 'In a framework module, use a private/protected constructor + static create(). Application classes resolved by the container are the exception: they take the container as their first constructor argument.', why: 'Controlled construction across the framework, while the container builds a class with `new Class(container)`.' },
  { rule: 'In the Stone.js monorepo, declare internal @stone-js/* deps as workspace:*.', why: 'Avoids resolving stale published versions (a real source of breakage).' },
  { rule: 'In the Stone.js monorepo, every bug fix earns a behavioural test (not a mock test); the gauge is 100% coverage.', why: 'Prove behaviour, not implementation.' }
]

const gaps: Gap[] = [
  { name: 'ORM', status: 'missing', note: 'By design there is no first-party ORM: use the data library you prefer and register it through a service provider.' },
  { name: 'scheduling (cron)', status: 'planned', note: 'No cron-style scheduler module yet. Until it ships, let the platform trigger the app: the generic serverless adapters accept scheduler and timer triggers (AWS schedulers, Azure Timer, GCP schedulers, Alibaba and Tencent Timer), or run your own cron.' },
  { name: 'OTLP and Prometheus exporters', status: 'planned', note: '`@stone-js/telemetry` ships a console exporter behind a pluggable exporter contract; OTLP and Prometheus exporters are on the roadmap.' },
  { name: 'hosted-provider drivers', status: 'planned', note: 'Queue, cache and realtime each ship memory and Redis drivers; drivers for hosted providers are on the roadmap.' },
  { name: 'SMS and push notification channels', status: 'missing', note: '`@stone-js/notifications` ships in-app, log and SMTP channels. Write another with `@NotificationChannel` (the package README shows an SMS channel).' },
  { name: 'view engines other than React', status: 'planned', note: 'Only React ships (`@stone-js/use-react`, `@stone-js/use-react-native`). `@stone-js/use-view` is the agnostic layer other engines build on; more engines are on the roadmap, driven by demand.' }
]

/**
 * The single, curated, machine-readable map of Stone.js, consulted by an agent in real time instead of
 * scanning every package. `version` is the release series the text was last checked against, not a
 * promise about the installed version.
 */
export const knowledgeBase: KnowledgeBase = {
  name: 'Stone.js',
  tagline: 'Focus on your domain. Stone.js is the context. Build once, deploy anywhere.',
  version: '0.8',
  concepts,
  modules,
  bestPractices,
  gaps
}

/**
 * Find a concept by id (case-insensitive).
 *
 * @param id - The concept id.
 * @returns The concept, or undefined.
 */
export function getConcept (id: string): Concept | undefined {
  return knowledgeBase.concepts.find((concept) => concept.id === id.toLowerCase())
}

/**
 * Full-text search across concepts, modules, best-practices and gaps.
 *
 * @param query - The search terms.
 * @returns Matching entries with their kind.
 */
export function searchKnowledge (query: string): Array<{ kind: string, title: string, text: string }> {
  const q = query.trim().toLowerCase()
  if (q.length === 0) { return [] }

  const results: Array<{ kind: string, title: string, text: string }> = []
  const match = (text: string): boolean => text.toLowerCase().includes(q)

  for (const c of knowledgeBase.concepts) {
    if (match(c.id) || match(c.title) || match(c.summary)) { results.push({ kind: 'concept', title: c.title, text: c.summary }) }
  }
  for (const m of knowledgeBase.modules) {
    if (match(m.package) || match(m.summary)) { results.push({ kind: 'module', title: m.package, text: m.summary }) }
  }
  for (const b of knowledgeBase.bestPractices) {
    if (match(b.rule) || match(b.why)) { results.push({ kind: 'best-practice', title: b.rule, text: b.why }) }
  }
  for (const g of knowledgeBase.gaps) {
    if (match(g.name) || match(g.note)) { results.push({ kind: 'gap', title: g.name, text: g.note }) }
  }

  return results
}
