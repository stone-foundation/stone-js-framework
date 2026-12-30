/**
 * What `stone check` knows about Stone.js, in one place, so that a rule says nothing the catalog
 * does not and a new module is one entry rather than a new rule.
 *
 * It names things and never decides anything. A key or an option that is absent from these lists is
 * never an error on that account: the rules only speak when an unknown word is close to a known one.
 */

/**
 * The namespaces under `stone.*` that the framework and its modules read.
 *
 * A test reads the framework's own sources and fails when one of them uses a namespace that is not
 * here, so a module added tomorrow cannot be forgotten.
 */
export const KNOWN_STONE_KEYS: readonly string[] = [
  'adapter', 'adapters', 'aliases', 'auth', 'authz', 'blueprint', 'browser', 'builder', 'cache', 'config',
  'createApp', 'debug', 'env', 'eventBus', 'fallback_locale', 'filesystem', 'http', 'i18n', 'kernel',
  'keyRouting', 'lifecycleHooks', 'listeners', 'liveConfigurations', 'locale', 'logger', 'mcp', 'mcpDev',
  'middleware', 'name', 'notifications', 'openapi', 'providers', 'queue', 'rateLimit', 'reactNative',
  'realtime', 'resources', 'router', 'secret', 'services', 'store', 'subscribers', 'telemetry', 'timezone',
  'useReact', 'useReactNative', 'validation'
]

/**
 * The keys of the namespaces the framework owns outright, one level down. A module may extend its
 * own namespace, so only these, which no module adds to, are checked at this depth.
 */
export const KNOWN_NESTED_KEYS: Readonly<Record<string, readonly string[]>> = {
  kernel: ['skipMiddleware', 'middleware', 'eventHandler', 'errorHandlers', 'responseResolver'],
  logger: ['level', 'useColors', 'useTimestamp', 'resolver'],
  router: [
    'prefix', 'composableProps', 'strict', 'protocolPolicy', 'maxDepth', 'maxUriLength', 'skipMiddleware',
    'eventEmitter', 'rules', 'defaults', 'dependencyResolver', 'bindings', 'matchers', 'dispatchers',
    'definitions', 'middleware', 'navigator'
  ]
}

/**
 * What a route definition can carry: the router's own fields, then what the modules read from it
 * (`validation`, `resource`, `auth`, `authz`, `rateLimit`, `openapi`, `mcp`) and what a route says
 * about its response.
 */
export const KNOWN_ROUTE_OPTIONS: readonly string[] = [
  'name', 'strict', 'prefix', 'fallback', 'method', 'methods', 'path', 'domain', 'isInternalHeader', 'protocol',
  'protocolPolicy', 'defaults', 'rules', 'bindings', 'handler', 'middleware', 'children', 'excludeMiddleware',
  'redirect', 'validation', 'resource', 'auth', 'authz', 'rateLimit', 'openapi', 'mcp', 'response', 'statusCode'
]

/** A module a project can install, and how an application turns it on. */
export interface ModuleActivation {
  /** The npm package. */
  package: string
  /** What turning it on leaves in the blueprint: a `stone.<namespace>` key, or an adapter of this platform. */
  leaves: { namespace: string } | { platform: string }
  /** The decorator that turns it on, as it is written. */
  decorator: string
  /** The blueprint that turns it on, for an application that declares everything by `define*`. */
  blueprint: string
  /** Its page on the documentation site. */
  docs: string
}

/**
 * The packages whose installation implies that the application uses them, and the one thing each
 * leaves in the blueprint when it is turned on. A module has two ways in, its decorator or its
 * blueprint, and both leave the same mark, so one test covers both.
 */
export const MODULE_ACTIVATIONS: readonly ModuleActivation[] = [
  { package: '@stone-js/node-http-adapter', leaves: { platform: 'node_http' }, decorator: '@NodeHttp()', blueprint: 'nodeHttpAdapterBlueprint', docs: '/docs/adapters/node-http' },
  { package: '@stone-js/node-cli-adapter', leaves: { platform: 'node_console' }, decorator: '@NodeConsole()', blueprint: 'nodeConsoleAdapterBlueprint', docs: '/docs/adapters/node-cli' },
  { package: '@stone-js/fetch-adapter', leaves: { platform: 'fetch' }, decorator: '@Fetch()', blueprint: 'fetchAdapterBlueprint', docs: '/docs/adapters/fetch' },
  { package: '@stone-js/browser-adapter', leaves: { platform: 'browser' }, decorator: '@Browser()', blueprint: 'browserAdapterBlueprint', docs: '/docs/adapters/browser' },
  { package: '@stone-js/validation', leaves: { namespace: 'validation' }, decorator: '@Validation()', blueprint: 'validationBlueprint', docs: '/docs/extensions/validation' },
  { package: '@stone-js/auth', leaves: { namespace: 'auth' }, decorator: '@Auth()', blueprint: 'authBlueprint', docs: '/docs/extensions/auth' },
  { package: '@stone-js/authz', leaves: { namespace: 'authz' }, decorator: '@Authz()', blueprint: 'authzBlueprint', docs: '/docs/extensions/authorization' },
  { package: '@stone-js/resources', leaves: { namespace: 'resources' }, decorator: '@Resources()', blueprint: 'resourcesBlueprint', docs: '/docs/extensions/resources' },
  { package: '@stone-js/i18n', leaves: { namespace: 'i18n' }, decorator: '@I18n()', blueprint: 'i18nBlueprint', docs: '/docs/extensions/i18n' },
  { package: '@stone-js/cache', leaves: { namespace: 'cache' }, decorator: '@Cache(options)', blueprint: 'cacheBlueprint', docs: '/docs/extensions/cache' },
  { package: '@stone-js/rate-limit', leaves: { namespace: 'rateLimit' }, decorator: '@RateLimit()', blueprint: 'rateLimitBlueprint', docs: '/docs/extensions/rate-limit' },
  { package: '@stone-js/queue', leaves: { namespace: 'queue' }, decorator: '@Queue(options)', blueprint: 'queueBlueprint', docs: '/docs/extensions/queue' },
  { package: '@stone-js/event-bus', leaves: { namespace: 'eventBus' }, decorator: '@EventBus(options)', blueprint: 'eventBusBlueprint', docs: '/docs/extensions/event-bus' },
  { package: '@stone-js/realtime', leaves: { namespace: 'realtime' }, decorator: '@Realtime(options)', blueprint: 'realtimeBlueprint', docs: '/docs/extensions/realtime' },
  { package: '@stone-js/notifications', leaves: { namespace: 'notifications' }, decorator: '@Notifications()', blueprint: 'notificationsBlueprint', docs: '/docs/extensions/notifications' },
  { package: '@stone-js/telemetry', leaves: { namespace: 'telemetry' }, decorator: '@Telemetry()', blueprint: 'telemetryBlueprint', docs: '/docs/extensions/telemetry' },
  { package: '@stone-js/openapi', leaves: { namespace: 'openapi' }, decorator: '@OpenApi()', blueprint: 'openApiBlueprint', docs: '/docs/extensions/openapi' },
  { package: '@stone-js/cloud-file', leaves: { namespace: 'filesystem' }, decorator: '@CloudFile(options)', blueprint: 'cloudFileBlueprint', docs: '/docs/extensions/cloud-file' },
  { package: '@stone-js/store', leaves: { namespace: 'store' }, decorator: '@Store()', blueprint: 'storeBlueprint', docs: '/docs/extensions/store' },
  { package: '@stone-js/mcp', leaves: { namespace: 'mcp' }, decorator: '@Mcp()', blueprint: 'mcpBlueprint', docs: '/docs/extensions/mcp-server' }
]
