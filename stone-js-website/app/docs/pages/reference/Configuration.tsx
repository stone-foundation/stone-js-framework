import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Pager } from '../../components/content'

const PATH = '/docs/reference/config'

const CORE_KEYS = [
  { key: 'stone.name', type: 'string', desc: 'The application name. Defaults to "Stone.js".' },
  { key: 'stone.env', type: "'development' | 'production' | 'test'", desc: <>The environment the app runs in. Defaults to <code>production</code>. The CLI supplies <code>development</code> under <code>stone dev</code> (and <code>stone serve</code>) when the app sets nothing, and nothing under <code>stone build</code>. A value the app sets wins. See <a href='/docs/essentials/environment'>Environment</a>.</> },
  { key: 'stone.debug', type: 'boolean', desc: 'Detailed errors with stack traces. Off by default.' },
  { key: 'stone.locale / fallback_locale', type: 'string', desc: 'Active and fallback locale. Both default to "en".' },
  { key: 'stone.timezone', type: 'string', desc: 'Default timezone. Defaults to "UTC".' },
  { key: 'stone.logger', type: 'object', desc: 'Logger settings, e.g. { level: "info" }.' },
  { key: 'stone.logger.level', type: "'trace' | 'debug' | 'info' | 'warn' | 'error'", desc: <>The least severe level the console logger writes. Defaults to <code>error</code>, so <code>info</code> and <code>warn</code> lines stay silent until you lower it. With <code>stone.debug</code> on, every level is written. In a typed application, give it as <code>LogLevel.INFO</code>, <code>LogLevel.DEBUG</code> and so on, from <code>@stone-js/core</code>.</> },
  { key: 'stone.logger.useTimestamp', type: 'boolean', desc: <>Prefixes each console line with an ISO 8601 UTC timestamp, such as <code>[2026-01-15T09:30:00.000Z] message</code>. Off by default.</> },
  { key: 'stone.adapters', type: 'array', desc: 'The stacked adapters. Usually set by adapter blueprints, not by hand.' },
  { key: 'stone.adapter.alias', type: 'string', desc: <>Picks which of several stacked adapters runs, by the <code>alias</code> each one declares (for example <code>{"@NodeHttp({ alias: 'a' })"}</code>). Set it as <code>{"adapter: { alias: 'a' }"}</code> in the application options: it is tried before <code>default: true</code>. Unset by default. See <a href='/docs/adapters#how-the-adapter-is-selected'>How the adapter is selected</a>.</> },
  { key: 'stone.adapter.rethrowOnError', type: 'boolean', desc: <>Whether an invocation whose handler throws is rejected, so the platform applies its retry or dead-letter policy. On by default (<code>true</code>); <code>false</code> resolves with the error handler&apos;s response instead. Read by the FaaS adapters only, and set as <code>rethrowOnError</code> in the adapter&apos;s own options. Each adapter page explains it in context: <a href='/docs/adapters/aws-lambda'>AWS Lambda</a>, <a href='/docs/adapters/gcp-cloud-functions'>Google Cloud Functions</a>, <a href='/docs/adapters/azure-functions'>Azure Functions</a>, <a href='/docs/adapters/alibaba-fc'>Alibaba Function Compute</a>, <a href='/docs/adapters/tencent-scf'>Tencent SCF</a>.</> },
  { key: 'stone.kernel.middleware', type: 'array', desc: 'Global middleware every event flows through.' },
  { key: 'stone.kernel.skipMiddleware', type: 'boolean', desc: <>When <code>true</code>, none of the global middleware (<code>stone.kernel.middleware</code>) runs. Off by default.</> },
  { key: 'stone.kernel.errorHandlers', type: 'object', desc: 'Maps error types to responses, kernel-wide.' },
  { key: 'stone.providers', type: 'array', desc: 'Service providers loaded into the container.' },
  { key: 'stone.services / listeners / subscribers', type: 'array', desc: 'Modules auto-registered at startup.' },
  { key: 'stone.lifecycleHooks', type: 'Record<string, Function[]>', desc: <>The listeners of each lifecycle hook, as arrays keyed by hook name (<code>onStart</code>, <code>onHandlingEvent</code>, and so on). <code>@Hook</code> and <code>defineHookListener</code> fill it for you; see <a href='/docs/essentials/hooks'>Hooks &amp; lifecycle</a>. An object of arrays in the application options works too.</> },
  { key: 'stone.aliases', type: 'object', desc: 'Class aliases registered when the app starts.' },
  { key: 'stone.router', type: 'object', desc: 'Router options (base path, strict matching); from @stone-js/router.' },
  { key: 'stone.resources.registry', type: 'object', desc: 'Named resources a route can refer to by name; filled by @ApiResource discovery.' },
  { key: 'stone.resources.params', type: 'object', desc: 'Query parameters a caller shapes a response with: { fields, include, fragment }. Defaults to fields, include, view.' },
  { key: 'stone.resources.onViolation', type: "'throw' | 'warn'", desc: 'What to do when a projection breaks the contract its resource publishes. Throwing is the default.' }
]

const BUILD_KEYS = [
  { key: 'stone.builder.target', type: 'string', desc: <>Which registered target builds the application: <code>server</code>, <code>react</code>, <code>native</code>, or one a package of yours registered. Deduced from what the app enabled when omitted. <code>--target</code> wins over it.</> },
  { key: 'stone.builder.rendering', type: "'csr' | 'ssr' | 'ssg'", desc: 'Pins the rendering strategy; deduced from the adapters when omitted. The --ssg flag selects ssg for one run.' },
  { key: 'stone.builder.lazy', type: 'boolean', desc: <>Whether views are code-split and loaded on demand. On by default (<code>true</code>) for a React application, with or without the router. Set it to <code>false</code> to keep one eager bundle, or pass <code>--no-lazy</code> for one run. With lazy views on, the application&apos;s own declarations must live in a <code>.ts</code> file, not in a <code>.tsx</code> file.</> },
  { key: 'stone.builder.imperative', type: 'boolean', desc: <>Tells the build the application is written with <code>define*</code> modules rather than decorators. Deduced when omitted: the build looks for <code>@StoneApp</code> in your sources.</> },
  { key: 'stone.builder.input.views', type: 'string (glob)', desc: 'The files the build treats as views, relative to the project root. Defaults to app/**/*.{tsx,jsx,mjsx}. Bound it to where your views live; see below.' },
  { key: 'stone.builder.input.app', type: 'string (glob)', desc: 'The modules loaded at startup when views are lazy, which leaves the views out. Defaults to app/**/*.{ts,js,mjs}.' },
  { key: 'stone.builder.input.all', type: 'string (glob)', desc: 'Every application source, loaded at startup when views are not lazy, and what the dev server loads. Defaults to app/**/*.{ts,tsx,js,jsx,mjs} for a React application.' },
  { key: 'stone.builder.input.mainCSS', type: 'string', desc: 'Entry stylesheet, auto-linked. Defaults to /assets/css/index.css.' },
  { key: 'stone.builder.output', type: 'string', desc: <>The file name of the server bundle in <code>dist/</code>. Defaults to <code>server.mjs</code>, and <code>stone preview</code> runs it.</> },
  { key: 'stone.builder.public', type: 'string', desc: 'A directory copied verbatim to the build root. Defaults to public.' },
  { key: 'stone.builder.ssg.routes', type: 'string[]', desc: 'Extra static paths to pre-render, ADDED to the routes auto-derived from your pages.' },
  { key: 'stone.builder.ssg.params', type: 'Record<string, string[]>', desc: 'Values a dynamic segment can take, so parameterized paths expand instead of being skipped. An optional segment also yields the path without it.' },
  { key: 'stone.builder.dotenv', type: 'object', desc: <>How .env files are loaded: <code>options</code> (parsing, with <code>expand</code> on by default) and <code>public</code> (the <code>.env.public</code> files whose values reach the browser). See <a href='/docs/blueprint/build#public-variables-for-the-browser'>Public variables for the browser</a>.</> },
  { key: 'stone.builder.watcher.ignored', type: 'string[]', desc: <>Globs, relative to the project root, that the dev server does not watch: a change to a matching file does not rebuild. Defaults to <code>node_modules/**</code>, <code>dist/**</code> and <code>.stone/**</code>, and the globs you give are added to those, they do not replace them. Only the source folder and the config files are watched in the first place. Read by <code>stone serve</code> and <code>stone dev</code> on a server build.</> },
  { key: 'stone.builder.watcher.debounce', type: 'number', desc: <>How long, in milliseconds, the dev server waits after the last change before it rebuilds, so a burst of saves rebuilds once. Defaults to <code>120</code>. <code>0</code> rebuilds on every change.</> },
  { key: 'stone.builder.server.printUrls', type: 'boolean', desc: <>Whether the server <code>stone build</code> generates prints its address at startup (<code>stone.adapter.printUrls</code>). On by default, and silent while <code>stone.logger.level</code> is the default <code>error</code>. The dev server does not read it: it prints the address when it starts and not after a restart.</> },
  { key: 'stone.builder.language', type: "'javascript' | 'typescript'", desc: <>Whether the project is written in JavaScript or TypeScript. Deduced when omitted: <code>typescript</code> when a <code>.ts</code> or <code>.tsx</code> file matches <code>stone.builder.input.all</code>. Set it when that guess is wrong. <code>--language</code> wins over it for one run. It decides, among other things, whether <code>stone typings</code> runs the type checker.</> },
  { key: 'stone.builder.browser.excludedModules', type: 'string[]', desc: 'Modules to keep out of the browser bundle (server-only code).' },
  { key: 'stone.builder.plugins', type: 'StoneCliPlugin[]', desc: <>CLI plugins that take part in the build. The explicit path, open to any package. See <a href='/docs/extending/cli-plugins'>Participate in the build</a>.</> },
  { key: 'stone.builder.autoDiscoverPlugins', type: 'boolean', desc: <>Whether first-party <code>@stone-js/*</code> plugins are found in your direct dependencies. On by default; <code>false</code> loads only what <code>plugins</code> lists.</> },
  { key: 'stone.builder.test', type: 'object', desc: <>The test run: <code>include</code>, <code>envFile</code>, <code>pattern</code> and a raw <code>vitest</code> escape hatch. See <a href='/docs/extensions/testing'>Testing</a>.</> },
  { key: 'stone.builder.vite / rollup', type: 'object', desc: 'Escape hatches: raw Vite (frontend) or Rollup (backend) config.' }
]

const VIEWS_GLOB = `import { defineBuilderConfig } from '@stone-js/cli'

export default defineBuilderConfig({
  // Pages, layouts and error pages are found here, and nowhere else.
  input: { views: 'app/{pages,layouts}/**/*.tsx' }
})`

const CORS_OPTIONS = [
  { key: 'origin', type: 'string | string[]', desc: <>Who may read the response. A list is an allow-list: the <code>Origin</code> of the request is echoed back when it is listed, and no <code>Access-Control-Allow-Origin</code> header is sent when it is not. A string is sent as it is to every caller, and <code>&apos;*&apos;</code> allows any origin. Empty by default: no origin is allowed, so the app stays same-origin until you name the ones you trust. <code>&apos;*&apos;</code> together with <code>credentials: true</code> is refused as a misconfiguration.</> },
  { key: 'methods', type: 'string | string[]', desc: <>The methods a preflight allows (<code>Access-Control-Allow-Methods</code>). Sent on the preflight only. Defaults to <code>*</code>.</> },
  { key: 'allowedHeaders', type: 'string[]', desc: <>The request headers a preflight allows (<code>Access-Control-Allow-Headers</code>). Empty by default: the headers the browser listed in <code>Access-Control-Request-Headers</code> are echoed back. Give an array: a single string is not read.</> },
  { key: 'exposedHeaders', type: 'string | string[]', desc: <>The response headers a script may read (<code>Access-Control-Expose-Headers</code>), sent on every response. Empty by default: none is sent.</> },
  { key: 'credentials', type: 'boolean', desc: <>Sends <code>Access-Control-Allow-Credentials: true</code> on every response, so the browser may attach cookies and authorization. Off by default. It needs a named <code>origin</code>, not <code>&apos;*&apos;</code>.</> },
  { key: 'maxAge', type: 'number', desc: <>How long, in seconds, a browser may cache a preflight answer (<code>Access-Control-Max-Age</code>). Sent on the preflight only. Defaults to <code>86400</code>, one day.</> },
  { key: 'preflightStop', type: 'boolean', desc: <>Whether the middleware answers the preflight itself. Off by default: the preflight goes on to the router, which answers with its own status. On, it is answered at once with <code>successStatus</code> and an empty body, even for a path no route handles.</> },
  { key: 'successStatus', type: 'number', desc: <>The status of a preflight answered with <code>preflightStop</code>. Defaults to <code>204</code>.</> }
]

const HTTP_KEYS = [
  { key: 'stone.http.body.limit', type: 'string', desc: <>The largest request body an HTTP adapter reads, as a size such as <code>&apos;1mb&apos;</code>. Defaults to <code>100kb</code>. A larger body is answered <code>413 Payload Too Large</code> on the Node, AWS Lambda and Tencent SCF HTTP adapters; not every HTTP adapter reads this key, and the adapter pages say which do (<a href='/docs/adapters/aws-lambda'>AWS Lambda</a>, <a href='/docs/adapters/tencent-scf'>Tencent SCF</a>). Set it in a configuration step (a <code>@Configuration</code> class or <code>defineConfig</code>), which runs after the blueprints merge: the same value in the <code>@StoneApp</code> options is overridden by the adapter&apos;s default when <code>@NodeHttp</code> is declared above <code>@StoneApp</code>.</> },
  { key: 'stone.http.cors', type: 'object', desc: <>The cross-origin policy. The key holds the options, listed under <a href='#cross-origin-requests-cors'>Cross-origin requests</a>. They apply once <code>@Cors</code>, or <code>corsBlueprint</code>, has installed CORS: the key alone installs nothing.</> },
  { key: 'stone.http.cookie.secret', type: 'string', desc: <>The secret that signs the cookies a response sets and verifies the ones a request carries. Unset by default: cookies are neither signed nor verified. Use at least 32 characters: with a shorter secret, a response that sets a cookie fails. A request whose cookie signature does not match fails too. Falls back to <code>stone.secret</code>. Read it from the environment; never commit it.</> },
  { key: 'stone.http.cookie.options', type: 'object', desc: <>Attributes applied to every cookie a response sets: <code>httpOnly</code>, <code>secure</code>, <code>sameSite</code>, <code>path</code>. Empty by default, so a cookie carries only what its <code>setCookie</code> call gave it. An attribute set here wins over the same attribute passed to <code>setCookie</code>.</> },
  { key: 'stone.secret', type: 'string', desc: <>An application secret. The HTTP adapters read it as the fallback of <code>stone.http.cookie.secret</code>; nothing else reads it.</> },
  { key: 'stone.http.proxies', type: '{ trustedIp: string[], untrustedIp: string[] }', desc: <>Which proxies the app believes. Each list holds IP addresses or ranges, or <code>&apos;*&apos;</code> for any. Both are empty by default: the <code>X-Forwarded-*</code> headers are ignored and <code>event.ip</code> is the address of the socket. When the connection comes from a trusted proxy, <code>ip</code>, <code>ips</code>, <code>protocol</code> and the host are read from <code>X-Forwarded-For</code>, <code>X-Forwarded-Proto</code> and <code>X-Forwarded-Host</code>. <code>untrustedIp</code> wins over <code>trustedIp</code>.</> },
  { key: 'stone.http.hosts.trusted', type: '(string | RegExp)[]', desc: <>The host names the app answers to, compared with the host of the request (the <code>X-Forwarded-Host</code> one behind a trusted proxy): exact names in lower case, without the port, or regular expressions. Empty by default: any host is accepted. A request for another host is refused before it reaches your handler.</> },
  { key: 'stone.http.limits.maxHeaders / maxCookies', type: 'number', desc: <>Caps on the number of request headers (default <code>100</code>) and of cookies (default <code>50</code>). <code>0</code> disables a check. Only <code>RequestLimitsMiddleware</code>, from <code>@stone-js/http-core</code>, enforces them, and no blueprint registers it: add it to <code>stone.kernel.middleware</code> yourself, as in the example below. A request over a limit is answered <code>431 Request Header Fields Too Large</code>.</> },
  { key: 'stone.http.etag.function', type: '((content, encoding) => string) | null', desc: <>Computes the <code>ETag</code> of a response body from its content and charset. Unset by default: the tag is a SHA-256 digest of the body. Return the tag without quotes, which are added for you. <code>null</code> sends no ETag.</> },
  { key: 'stone.http.json.spaces', type: 'number | string', desc: <>The indentation of JSON responses: a number of spaces, or a string such as <code>&apos;\t&apos;</code>. Empty by default, which writes compact JSON.</> },
  { key: 'stone.http.json.escape', type: 'boolean', desc: <>Writes <code>&amp;</code>, <code>&lt;</code> and <code>&gt;</code> in JSON responses as <code>\u0026</code>, <code>\u003c</code> and <code>\u003e</code>, so the body is safe to inline in HTML. On by default; <code>false</code> leaves the characters as they are.</> },
  { key: 'stone.http.json.replacer', type: 'function', desc: <>Passed to <code>JSON.stringify</code> as its replacer when a response is written. Unset by default.</> },
  { key: 'stone.http.jsonp.callback.name', type: 'string', desc: <>The query parameter that carries the name of the JSONP callback, as in <code>?callback=render</code>. Defaults to <code>callback</code>. A JSONP response for a request without it fails.</> },
  { key: 'stone.http.allowMethodOverride', type: 'boolean', desc: <>Lets a <code>POST</code> stand in for <code>PUT</code>, <code>PATCH</code> or <code>DELETE</code>, for clients such as HTML forms that only send <code>GET</code> and <code>POST</code>. The target is named by the <code>X-HTTP-Method-Override</code> header or by a <code>$method$</code> field of a form body. On by default; <code>false</code> keeps every request as it was sent. Read by the Node HTTP adapter.</> },
  { key: 'stone.http.files.upload', type: 'object', desc: <>The options of the multipart parser: <code>limits.fileSize</code> in bytes (10 MiB by default), <code>limits.files</code>, <code>limits.fields</code>, and <code>prefix</code>, the start of the temporary file names (<code>file-</code> by default). Give limits as numbers: a size string such as <code>&apos;1mb&apos;</code> is not parsed. A request over a limit is refused. Uploads are read only when <code>MetaFilesEventMiddleware</code>, from <code>@stone-js/node-http-adapter</code>, is among the adapter&apos;s middleware: <code>{"@NodeHttp({ default: true, middleware: [MetaFilesEventMiddleware] })"}</code>.</> },
  { key: 'stone.http.files.download', type: 'object', desc: <>The options of file responses (<code>fileHttpResponse</code>): <code>maxAge</code> (seconds, or a string such as <code>&apos;1h&apos;</code>), <code>immutable</code>, <code>cacheControl</code> and <code>acceptRanges</code> (<code>false</code> removes the header), and <code>headers</code>, extra headers to send. By default a file is sent with <code>Cache-Control: public, max-age=0</code> and <code>Accept-Ranges: bytes</code>.</> }
]

const FRONTEND_KEYS = [
  { key: 'stone.useReact.rootElementId', type: 'string', desc: <>The <code>id</code> of the element the app mounts into in the browser, and of the root <code>div</code> of the HTML shell the server renders. Defaults to <code>root</code>. An element with that id has to exist in the page, or the app fails with <code>Root container is required to render React components.</code></> },
  { key: 'stone.useReact.ignorePlatforms', type: 'string[]', desc: <>The platforms where React does not render. Defaults to <code>node_console</code>, and the entries you give are kept next to it. Name the platform of an adapter, <code>node_http</code> for Node HTTP, and that adapter no longer renders pages to HTML.</> },
  { key: 'stone.useReact.viewTransitions', type: 'boolean', desc: <>Wraps a client-side navigation in the browser&apos;s View Transitions API. On by default: the first render never transitions, the following ones do. <code>false</code> turns it off. Set it with <code>blueprint.set(&apos;stone.useReact.viewTransitions&apos;, false)</code> in a configuration step. See <a href='/docs/frontend/navigation'>Navigation</a>.</> },
  { key: 'stone.useReact.scrollRestoration', type: 'boolean', desc: <>Takes scroll restoration over from the browser: after the first render <code>history.scrollRestoration</code> is <code>manual</code>. On by default; <code>false</code> leaves the browser&apos;s own behaviour (<code>auto</code>). Set it the same way as <code>viewTransitions</code>. See <a href='/docs/frontend/navigation'>Navigation</a>.</> }
]

const NODE_KEYS = [
  { key: 'stone.adapter.printUrls', type: 'boolean', desc: <>Prints the address the server listens on once it has started, as an <code>info</code> line (<code>Local: http://localhost:8080/</code>). Off by default, and silent while <code>stone.logger.level</code> is the default <code>error</code>. <code>stone build</code> turns it on in the server it generates; see <code>stone.builder.server.printUrls</code>.</> },
  { key: 'stone.adapter.isSsl', type: 'boolean', desc: <>Serves HTTPS instead of HTTP. Off by default. Give the TLS material in <code>stone.adapter.server</code>, as <code>{'{ key, cert }'}</code>. A plain HTTP request to the HTTPS server fails.</> },
  { key: 'stone.adapter.serverMiddleware', type: 'Array<(req, res, next) => void>', desc: <>Plain Node middleware that runs on the raw request, in the order given, before Stone.js builds the event. One may answer on its own and end the response; a call to <code>next()</code> hands the request on. Empty by default.</> }
]

const EXTENSION_KEYS = [
  { key: 'stone.auth.privateKey', type: 'string (PEM)', desc: <>The PKCS8 private key that signs tokens with an asymmetric <code>algorithm</code> such as <code>RS256</code>; the <code>publicKey</code> (SPKI PEM) verifies them. Without an <code>algorithm</code> the default <code>HS256</code> is used, which a private key cannot sign. When <code>secret</code> is set it wins. See <a href='/docs/extensions/auth'>Auth</a>.</> },
  { key: 'stone.realtime.url', type: 'string', desc: <>The WebSocket endpoint a <code>RealtimeClient</code> connects to, such as <code>wss://api.example.com/ws</code>. The client requires it: without it the app fails at start with <code>A realtime client requires stone.realtime.url</code>. It is not the address of a broker; connections are listed under <code>stone.realtime.connections</code>. See <a href='/docs/extensions/realtime'>Realtime</a>.</> }
]

const CORS_DECL = `
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { Cors } from '@stone-js/http-core'

@Cors({
  origin: ['https://app.example.com'],
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  exposedHeaders: ['X-Total'],
  credentials: true,
  maxAge: 600,
  preflightStop: true
})
@NodeHttp({ default: true })
@Routing()
@StoneApp({ name: 'tasks' })
export class Application {}
`

const CORS_IMP = `
import { defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'
import { corsBlueprint } from '@stone-js/http-core'

export const Application = defineStoneApp(
  {
    name: 'tasks',
    http: {
      cors: {
        origin: ['https://app.example.com'],
        methods: ['GET', 'POST'],
        allowedHeaders: ['Content-Type', 'Authorization'],
        exposedHeaders: ['X-Total'],
        credentials: true,
        maxAge: 600,
        preflightStop: true
      }
    }
  },
  [routerBlueprint, nodeHttpAdapterBlueprint, corsBlueprint]
)
`

const CORS_PREFLIGHT = `curl -i -X OPTIONS http://localhost:8080/tasks \\
  -H 'Origin: https://app.example.com' \\
  -H 'Access-Control-Request-Method: POST'`

const CORS_ANSWER = `HTTP/1.1 204 No Content
access-control-allow-credentials: true
access-control-allow-headers: Content-Type,Authorization
access-control-allow-methods: GET,POST
access-control-allow-origin: https://app.example.com
access-control-expose-headers: X-Total
access-control-max-age: 600
content-length: 0
vary: Origin`

const HTTP_DECL = `
import { getString } from '@stone-js/env'
import { Configuration, IBlueprint } from '@stone-js/core'
import { RequestLimitsMiddleware } from '@stone-js/http-core'

@Configuration()
export class HttpConfiguration {
  configure (blueprint: IBlueprint): void {
    blueprint
      .set('stone.http.cookie.secret', getString('COOKIE_SECRET'))
      .set('stone.http.cookie.options', { httpOnly: true, sameSite: 'lax', path: '/' })
      .set('stone.http.proxies.trustedIp', ['10.0.0.0/8'])
      .set('stone.http.hosts.trusted', ['tasks.example.com', /\\.tasks\\.example\\.com$/])
      .set('stone.http.limits.maxHeaders', 60)
      .add('stone.kernel.middleware', { module: RequestLimitsMiddleware, isClass: true })
  }
}
`

const HTTP_IMP = `
import { getString } from '@stone-js/env'
import { defineConfig } from '@stone-js/core'
import { RequestLimitsMiddleware } from '@stone-js/http-core'

export const HttpConfiguration = defineConfig((blueprint) => {
  blueprint
    .set('stone.http.cookie.secret', getString('COOKIE_SECRET'))
    .set('stone.http.cookie.options', { httpOnly: true, sameSite: 'lax', path: '/' })
    .set('stone.http.proxies.trustedIp', ['10.0.0.0/8'])
    .set('stone.http.hosts.trusted', ['tasks.example.com', /\\.tasks\\.example\\.com$/])
    .set('stone.http.limits.maxHeaders', 60)
    .add('stone.kernel.middleware', { module: RequestLimitsMiddleware, isClass: true })
})
`

const FRONT_DECL = `
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { UseReact } from '@stone-js/use-react'
import { Browser } from '@stone-js/browser-adapter'

@Browser()
@UseReact({ rootElementId: 'app', ignorePlatforms: ['aws_lambda_http'] })
@Routing()
@StoneApp({ name: 'tasks-ui' })
export class Application {}
`

const FRONT_IMP = `
import { defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { useReactBlueprint } from '@stone-js/use-react'
import { browserAdapterBlueprint } from '@stone-js/browser-adapter'

export const Application = defineStoneApp(
  {
    name: 'tasks-ui',
    useReact: { rootElementId: 'app', ignorePlatforms: ['aws_lambda_http'] }
  },
  [routerBlueprint, useReactBlueprint, browserAdapterBlueprint]
)
`

const NODE_DECL = `
import { IncomingMessage, ServerResponse } from 'node:http'
import { LogLevel, StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { NodeHttp } from '@stone-js/node-http-adapter'

// Plain Node middleware: it sees the raw request, before Stone.js builds the event
const health = (req: IncomingMessage, res: ServerResponse, next: () => void): void => {
  if (req.url !== '/healthz') return next()
  res.end('ok')
}

@NodeHttp({ default: true, printUrls: true, serverMiddleware: [health] })
@Routing()
@StoneApp({ name: 'tasks', logger: { level: LogLevel.INFO } })
export class Application {}
`

const NODE_IMP = `
import { IncomingMessage, ServerResponse } from 'node:http'
import { IBlueprint, LogLevel, defineConfig, defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'

const health = (req: IncomingMessage, res: ServerResponse, next: () => void): void => {
  if (req.url !== '/healthz') return next()
  res.end('ok')
}

export const Application = defineStoneApp(
  { name: 'tasks', logger: { level: LogLevel.INFO } },
  [routerBlueprint, nodeHttpAdapterBlueprint]
)

// The adapter in use is copied to stone.adapter after configure: set its keys in afterConfigure
export const NodeConfiguration = defineConfig({
  afterConfigure (blueprint: IBlueprint): void {
    blueprint.set('stone.adapter.printUrls', true)
    blueprint.set('stone.adapter.serverMiddleware', [health])
  }
})
`

const SET_DECL = `
import { LogLevel, StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { NodeHttp } from '@stone-js/node-http-adapter'

@NodeHttp({ default: true })
@Routing()
@StoneApp({ name: 'tasks', logger: { level: LogLevel.DEBUG } })
export class Application {}
`

const SET_IMP = `
import { LogLevel, defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'

export const Application = defineStoneApp(
  { name: 'tasks', logger: { level: LogLevel.DEBUG } },
  [routerBlueprint, nodeHttpAdapterBlueprint]
)
`

interface KeyRow { key: string, type: string, desc: string | JSX.Element }

function KeyTable ({ rows, head = 'Key' }: { rows: KeyRow[], head?: string }): JSX.Element {
  return (
    <div className='table-wrap'>
      <table>
        <thead><tr><th>{head}</th><th>Type</th><th>Purpose</th></tr></thead>
        <tbody>
          {rows.map((k) => <tr key={k.key}><td>{k.key}</td><td>{k.type}</td><td>{k.desc}</td></tr>)}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Reference: configuration keys.
 */
@Page(PATH, { layout: 'docs' })
export class Configuration implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Configuration reference',
      description: 'The Blueprint, addressed by dotted stone.* keys: the common keys and where they come from.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Reference' title='Configuration reference' />
        <Lead>
          All configuration lives on one Blueprint, addressed by dotted <code>stone.*</code> keys.
          You rarely set most of them directly: decorators and blueprints write them for you. This
          is the map of what ends up there.
        </Lead>

        <H2>Where keys come from</H2>
        <p>
          Three sources feed the Blueprint, resolved once at startup: your decorators (introspected
          into keys), imperative <code>define*</code> meta-modules, and the config passed to
          <code> @StoneApp</code> / <code>defineStoneApp</code>. Later sources refine earlier ones;
          the result is frozen before the first event.
        </p>

        <H2>Core keys</H2>
        <KeyTable rows={CORE_KEYS} />
        <p>
          Note the nesting: global middleware is <code>stone.kernel.middleware</code>, not
          <code> stone.middleware</code>. The kernel sub-tree holds everything the core applies per
          event; the top level holds what the app is. For the same reason, a
          <code> middleware</code> option passed to <code>defineStoneApp</code> or <code>@StoneApp</code> registers
          nothing: declare global middleware with <code>{"@Middleware({ global: true })"}</code>, under
          <code> kernel</code> in the application options, or add it to <code>stone.kernel.middleware</code> in
          a configuration step.
        </p>

        <H2>HTTP keys</H2>
        <p>
          The HTTP layer, <code>@stone-js/http-core</code>, reads the <code>stone.http.*</code> keys for
          every HTTP adapter. Its defaults travel with the adapter&apos;s blueprint, so set a key in a
          configuration step, as below, rather than in the <code>@StoneApp</code> options: the note on
          <code> stone.http.body.limit</code> says why.
        </p>
        <KeyTable rows={HTTP_KEYS} />
        <CodeTabs file='app/configurations/HttpConfiguration.ts' decl={HTTP_DECL} imp={HTTP_IMP} />

        <H3>Cross-origin requests (CORS)</H3>
        <p>
          A browser lets a page read a response from another origin only when that server opts in with
          <code> Access-Control-*</code> headers. Before a request that is not simple (a JSON
          <code> POST</code>, a custom header, credentials) the browser sends a <em>preflight</em>: an
          <code> OPTIONS</code> request that asks what is allowed. <code>@Cors</code>, or
          <code> corsBlueprint</code> in the imperative form, installs CORS on the whole application: a
          kernel middleware decorates every response, and the adapter adds the same headers when a
          request fails before the kernel runs. The <code>stone.http.cors</code> options shape the answer.
        </p>
        <KeyTable head='Option' rows={CORS_OPTIONS} />
        <CodeTabs file='app/Application.ts' decl={CORS_DECL} imp={CORS_IMP} />
        <p>
          A browser would send the preflight itself. Sent by hand from the allowed origin, it is
          answered with the policy:
        </p>
        <Code file='terminal' lang='bash'>{CORS_PREFLIGHT}</Code>
        <Code file='response' lang='text'>{CORS_ANSWER}</Code>
        <p>
          Headers that have nothing to do with CORS are left out. From an origin that is not on the
          list the same request gets the same answer without <code>Access-Control-Allow-Origin</code>,
          and the browser then refuses to let the page read the response.
        </p>
        <Callout kind='important' title='Declare @Cors above @NodeHttp, and set one key at a time'>
          Declared below <code>@NodeHttp</code>, <code>@Cors</code> loses the scalar options
          (<code>maxAge</code>, <code>preflightStop</code>), because the adapter&apos;s defaults are applied after it.
          And in a configuration step, set a key of the policy, as in
          <code> blueprint.set(&apos;stone.http.cors.origin&apos;, [...])</code>: setting the whole
          <code> stone.http.cors</code> object replaces it, and the defaults of the options you left out go with it.
        </Callout>

        <H2>Frontend keys</H2>
        <p>
          The React renderer reads <code>stone.useReact.*</code>, next to the pages, layouts and error
          pages it collects under the same key. <code>@UseReact</code> takes the options of the first two
          below; the other two are set in a configuration step.
        </p>
        <KeyTable rows={FRONTEND_KEYS} />
        <CodeTabs file='app/Application.ts' decl={FRONT_DECL} imp={FRONT_IMP} />

        <H2>Node HTTP adapter keys</H2>
        <p>
          The adapter in use is copied to <code>stone.adapter</code> once the blueprint is built, and the
          Node HTTP adapter reads these keys there. Set them in its own options, or in
          <code> afterConfigure</code>: a plain <code>configure</code> step can still be overwritten by the
          adapter&apos;s defaults for the keys it defines, such as <code>serverMiddleware</code>.
          See <a href='/docs/adapters/node-http'>Node HTTP</a> for the adapter itself.
        </p>
        <KeyTable rows={NODE_KEYS} />
        <CodeTabs file='app/Application.ts' decl={NODE_DECL} imp={NODE_IMP} />

        <H2>Extension keys</H2>
        <p>
          Every extension owns its sub-tree and documents it on its own page. These two are the keys
          most often looked for here.
        </p>
        <KeyTable rows={EXTENSION_KEYS} />

        <H2>Build keys</H2>
        <p>
          The build namespace lives under <code>stone.builder.*</code> and is read by the CLI, not the
          kernel. It is the one place where a value shapes the artifact rather than the running app.
          In <code>stone.config.mjs</code>, written with <code>defineBuilderConfig</code>, the keys are
          flat and carry no prefix: <code>lazy</code> there is <code>stone.builder.lazy</code>. A key
          nested under a <code>builder</code> property is not read.
        </p>
        <KeyTable rows={BUILD_KEYS} />

        <H3>Bounding where views are searched</H3>
        <p>
          <code>stone.builder.input.views</code> is a glob, relative to the project root, of the files
          the build treats as views. Its default, <code>{'app/**/*.{tsx,jsx,mjsx}'}</code>, is every JSX file under
          <code> app/</code>. Three things read it:
        </p>
        <ul>
          <li>Target detection: a project with no file matching it is not recognised as a React application, and is built as a service, unless <code>stone.builder.target</code> (or <code>--target</code>) names the target.</li>
          <li>With lazy views on, the scan that finds your pages, layouts and error pages, and the check that no application declaration hides in one of those files.</li>
          <li>With lazy views on, the registry the client uses to load them on demand: every matching file becomes a candidate chunk.</li>
        </ul>
        <p>
          The last point is why the default is worth narrowing. A glob that matches every JSX file also
          turns the components your views merely share (a header, a footer) into chunks of their own,
          although nothing ever loads them by path. Pointing the glob at where your views actually live
          keeps them out of the registry:
        </p>
        <Code file='stone.config.mjs' lang='js'>{VIEWS_GLOB}</Code>
        <Callout kind='important' title='Everything that declares a view has to match'>
          A page, layout or error page outside the glob is not registered: the client has no route
          for it, and navigating there ends in a not-found error. The file is not checked for
          application declarations either. The rest of <code>app/</code> is loaded at startup through
          <code> stone.builder.input.app</code> (default <code>{'app/**/*.{ts,js,mjs}'}</code>), which is why
          a <code>.tsx</code> file holding the application itself is left out of the startup set. See
          <a href='/docs/routing#growing-a-single-file-app'> Growing a single-file app</a>.
        </Callout>

        <H2>Reading and setting</H2>
        <Code file='app/example.ts'>{`// read, with a default
const level = config.get('stone.logger.level', 'info')`}</Code>
        <p>
          Setting is done where the key belongs: in the options of <code>@StoneApp</code> or
          <code> defineStoneApp</code>, or in a configuration step.
        </p>
        <CodeTabs file='app/Application.ts' decl={SET_DECL} imp={SET_IMP} />

        <Callout kind='note' title='Adapters and extensions extend the namespace'>
          Every adapter and extension owns its own sub-tree under <code>stone.*</code> (for example
          the validation, auth or router keys). Their pages document those keys; this reference
          covers the core, the HTTP layer, the keys an application most often sets on the Node HTTP
          adapter and the React renderer, and the shared build keys.
        </Callout>

        <Pager {...siblings(PATH)} />
      </>
    )
  }
}
