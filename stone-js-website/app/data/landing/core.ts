/**
 * The core composer's facts: which adapters and modules there are, what each one installs and which decorator it is,
 * and the rules that turn a choice into an app (the kind of app it makes, the decorators it needs, the packages to install).
 * Rules are logic, so they live here and return structure; the sentences about them are copy, in the `landing-core` catalog.
 */
export type AdapterKind = 'server' | 'front' | 'tool'

export interface CoreAdapter {
  /** The label of the toggle. */
  key: string
  /** The decorator, without the `@`. */
  decorator: string
  kind: AdapterKind
  pkg: string
}

export interface CoreModule {
  /** The label of the toggle, and the name of the package under `@stone-js/`. */
  key: string
  /** The decorator, without the `@`. */
  decorator: string
}

export const CORE_ADAPTERS: readonly CoreAdapter[] = [
  { key: 'node-http', decorator: 'NodeHttp', kind: 'server', pkg: '@stone-js/node-http-adapter' },
  { key: 'aws-lambda', decorator: 'AwsLambdaHttp', kind: 'server', pkg: '@stone-js/aws-lambda-http-adapter' },
  { key: 'edge', decorator: 'Fetch', kind: 'server', pkg: '@stone-js/fetch-adapter' },
  { key: 'gcp', decorator: 'GcpCloudFunctionsHttp', kind: 'server', pkg: '@stone-js/gcp-cloud-functions-http-adapter' },
  { key: 'azure', decorator: 'AzureFunctionsHttp', kind: 'server', pkg: '@stone-js/azure-functions-http-adapter' },
  { key: 'browser', decorator: 'Browser', kind: 'front', pkg: '@stone-js/browser-adapter' },
  { key: 'cli', decorator: 'NodeConsole', kind: 'tool', pkg: '@stone-js/node-cli-adapter' },
  { key: 'mobile', decorator: 'ReactNative', kind: 'front', pkg: '@stone-js/react-native-adapter' }
]

export const CORE_MODULES: readonly CoreModule[] = [
  { key: 'validation', decorator: 'Validation' },
  { key: 'auth', decorator: 'Auth' },
  { key: 'openapi', decorator: 'OpenApi' },
  { key: 'i18n', decorator: 'I18n' },
  { key: 'queue', decorator: 'Queue' },
  { key: 'realtime', decorator: 'Realtime' },
  { key: 'event-bus', decorator: 'EventBus' },
  { key: 'mcp', decorator: 'Mcp' }
]

/** The package `@Routing()` comes from: the router, installed whenever the code the composer writes routes. */
const ROUTER_PACKAGE = '@stone-js/router'

/** What the three things the kernel is built on are called. */
export const KERNEL_PARTS: readonly string[] = ['pipeline', 'service-container', 'config']

/** What the composer starts with. */
export const DEFAULT_ADAPTERS: readonly string[] = ['node-http']
export const DEFAULT_MODULES: readonly string[] = ['validation', 'auth']

/** The kind of app a set of adapters makes. */
export type Shape = 'none' | 'universal' | 'spa' | 'api' | 'cli'

/** A line of the code the composer writes. `note` is a line of prose, said by the view; the others are code. */
export type CoreLine =
  | { kind: 'note' }
  | { kind: 'decorator' | 'declaration', text: string }

export interface CoreComposition {
  shape: Shape
  lines: CoreLine[]
  /** What to install, in the order of the catalogue: the adapters, the router when the app routes, then the modules. */
  packages: string[]
  /** Whether the app routes: the code writes `@Routing()` and the router is installed with it. */
  routed: boolean
  adapterCount: number
  moduleCount: number
}

/** Adds the key to the selection, or takes it out. */
export const toggle = (list: readonly string[], key: string): string[] =>
  list.includes(key) ? list.filter((k) => k !== key) : [...list, key]

const shapeOf = (adapters: readonly CoreAdapter[]): Shape => {
  if (adapters.length === 0) return 'none'
  const hasFront = adapters.some((a) => a.kind === 'front')
  const hasServer = adapters.some((a) => a.kind === 'server')
  if (hasFront && hasServer) return 'universal'
  if (hasFront) return 'spa'
  return hasServer ? 'api' : 'cli'
}

/**
 * Everything the composer shows, derived from the two selections. The lists keep the order of the catalogue, whatever
 * the order of the clicks.
 *
 * @param adapterKeys - The adapters that are on.
 * @param moduleKeys - The modules that are on.
 * @returns The kind of app, the code lines, the packages and the counts.
 */
export function compose (adapterKeys: readonly string[], moduleKeys: readonly string[]): CoreComposition {
  const adapters = CORE_ADAPTERS.filter((a) => adapterKeys.includes(a.key))
  const modules = CORE_MODULES.filter((m) => moduleKeys.includes(m.key))
  const onlyTool = adapters.length === 1 && adapters[0].kind === 'tool'
  const routed = adapters.length > 0 && !onlyTool

  const lines: CoreLine[] = []
  if (adapters.length === 0) lines.push({ kind: 'note' })
  // copy-ok: the lines of this composer are code, not words
  if (routed) lines.push({ kind: 'decorator', text: '@Routing()' })
  adapters.forEach((a, i) => lines.push({
    kind: 'decorator',
    text: `@${a.decorator}${adapters.length > 1 && i === 0 ? '({ default: true })' : '()'}`
  }))
  modules.forEach((m) => lines.push({ kind: 'decorator', text: `@${m.decorator}()` }))
  lines.push({ kind: 'decorator', text: '@StoneApp()' }) // copy-ok: code
  lines.push({ kind: 'declaration', text: 'export class Application {}' }) // copy-ok: code

  return {
    shape: shapeOf(adapters),
    lines,
    packages: [...adapters.map((a) => a.pkg), ...(routed ? [ROUTER_PACKAGE] : []), ...modules.map((m) => `@stone-js/${m.key}`)],
    routed,
    adapterCount: adapters.length,
    moduleCount: modules.length
  }
}
