import json from '@rollup/plugin-json'
import babel from '@rollup/plugin-babel'
import { multiEntry } from './multiEntry'
import commonjs from '@rollup/plugin-commonjs'
import nodeResolve from '@rollup/plugin-node-resolve'
import nodeExternals from 'rollup-plugin-node-externals'
import fsExtra from 'fs-extra'
import { join } from 'node:path'
import { basePath } from '@stone-js/filesystem'
import { createRequire } from 'node:module'
import { existsSync, readdirSync } from 'node:fs'
import { defineConfig, Plugin, RollupLog, LoggingFunction } from 'rollup'

const { readJsonSync } = fsExtra

/** Memoized set of optional peers no consumer installed, computed once per build. */
let unresolvablePeers: Set<string> | undefined

/**
 * Collect the optional peer dependencies declared by the installed `@stone-js/*` packages that the
 * project has NOT installed.
 *
 * Nine packages ship optional peers (js-yaml, ioredis, ws, the cloud SDKs...): each is imported
 * lazily, behind the branch that needs it, precisely so an app pays for only what it uses. Rollup
 * still sees the specifier and, unable to resolve it, warns "could not be resolved - treating it as
 * an external dependency" on every build. Treating them as external up front is what the warning
 * suggests anyway, minus the noise, and it is scoped to what is genuinely absent: an installed
 * optional peer keeps its normal resolution.
 *
 * @returns The unresolvable optional peer names.
 */
function collectUnresolvableOptionalPeers (): Set<string> {
  if (unresolvablePeers !== undefined) { return unresolvablePeers }

  unresolvablePeers = new Set<string>()
  const scopeDir = basePath('node_modules', '@stone-js')

  if (!existsSync(scopeDir)) { return unresolvablePeers }

  const require = createRequire(basePath('package.json'))

  for (const name of readdirSync(scopeDir)) {
    const manifest = join(scopeDir, name, 'package.json')
    if (!existsSync(manifest)) { continue }

    const meta = readJsonSync(manifest, { throws: false })?.peerDependenciesMeta ?? {}

    for (const [peer, options] of Object.entries<{ optional?: boolean }>(meta)) {
      if (options?.optional !== true) { continue }
      try {
        require.resolve(peer)
      } catch {
        unresolvablePeers.add(peer)
      }
    }
  }

  return unresolvablePeers
}

/**
 * Whether a module id is an optional peer the project did not install.
 *
 * Used as Rollup's `external` predicate. Subpaths count (`ioredis/cluster`), since a package that is
 * absent cannot have resolvable subpaths either.
 *
 * @param id - The module id Rollup is resolving.
 * @returns True when the id must be treated as external.
 */
export function isUnresolvableOptionalPeer (id: string): boolean {
  const peers = collectUnresolvableOptionalPeers()
  return peers.has(id) || [...peers].some((peer) => id.startsWith(`${peer}/`))
}

/**
 * Drop circular-dependency warnings coming from `node_modules`, keep everything else.
 *
 * Dependencies legitimately contain cycles (zod and zod-to-json-schema, reached through the MCP
 * SDK, emit around twenty lines on their own). The application author cannot act on any of them,
 * and a wall of warnings on an otherwise successful build reads as a failure. Cycles in the user's
 * own code still warn, because those are actionable.
 *
 * @param warning - The Rollup warning.
 * @param warn - The default Rollup warning handler.
 */
export function onwarnSkipVendorCycles (warning: RollupLog, warn: LoggingFunction): void {
  if (
    warning.code === 'CIRCULAR_DEPENDENCY' &&
    /node_modules[/\\]/.test(`${warning.message ?? ''}${warning.ids?.join(' ') ?? ''}`)
  ) { return }

  warn(warning)
}

/**
 * Whether a dynamic import specifier names a package (`ws`, `@aws-sdk/client-s3`, `ioredis/cluster`)
 * rather than a file (`./catalog.mjs`, `/abs/path.mjs`) or a scheme (`node:os`, `file:///x.mjs`).
 *
 * @param specifier - The literal given to `import()`.
 * @returns True for a package specifier.
 */
function isPackageSpecifier (specifier: string): boolean {
  return !/^(\.{0,2}\/|[a-z][a-z\d+.-]*:|\\|$)/i.test(specifier)
}

/**
 * Collect the package specifiers a module loads through a literal `import('pkg')`.
 *
 * @param node - An ESTree node, or anything under one.
 * @param found - Receives the package specifiers.
 */
function collectLazyPackages (node: unknown, found: Set<string>): void {
  if (typeof node !== 'object' || node === null) { return }

  if (Array.isArray(node)) {
    node.forEach((child) => collectLazyPackages(child, found))
    return
  }

  const { type, source } = node as { type?: unknown, source?: { type?: unknown, value?: unknown } }

  if (type === 'ImportExpression' && source?.type === 'Literal' && typeof source.value === 'string' && isPackageSpecifier(source.value)) {
    found.add(source.value)
  }

  Object.values(node).forEach((child) => collectLazyPackages(child, found))
}

/**
 * Evaluate a package the application loads lazily BEFORE the module that loads it.
 *
 * The server artefact is one file (`inlineDynamicImports`), so a lazy `import('ws')` cannot stay a
 * separate chunk: the package is inlined, and Rollup places the inlined code after every static
 * dependency of the entry, on the grounds that nothing awaits it yet. The generated `server.mjs`
 * does await it: `await stoneApp(...).run()` is top-level, and `run()` is what loads `ws`, `ioredis`
 * and the cloud SDKs while the application boots. The import then resolves to a namespace that is
 * not built yet and the application dies with `WebSocketServer is not a constructor`, which is why
 * `rollup.bundle.external` had to list the package.
 *
 * Nothing is lost by moving the evaluation earlier. The inlined code already ran at startup, right
 * after the entry; it simply ran too late. So a literal `import('pkg')` that Rollup bundles also
 * becomes a static dependency of the module that wrote it, and Rollup evaluates `pkg` first. A package
 * left external (listed in `external`, an optional peer the project did not install, a Node built-in)
 * is untouched: it stays a real, lazy `import()` that keeps its own `catch`. The application's own
 * relative lazy modules are untouched too, because a module may legitimately import lazily to break
 * a cycle and evaluating it first would turn that into a startup error.
 *
 * @returns The Rollup plugin. Place it after `commonjs()`, so it reads the converted source.
 */
function lazyPackagesFirst (): Plugin {
  return {
    name: 'stone-lazy-packages-first',
    async transform (code, id) {
      if (id.startsWith('\0') || !code.includes('import(')) { return null }

      const packages = new Set<string>()
      try {
        collectLazyPackages(this.parse(code), packages)
      } catch {
        return null // Not our job to report a syntax error: Rollup does, with its own context.
      }

      const bundled: string[] = []
      for (const specifier of packages) {
        const resolved = await this.resolve(specifier, id)
        if (resolved !== null && resolved.external === false) { bundled.push(specifier) }
      }

      if (bundled.length === 0) { return null }

      const imports = bundled.map((name) => `import ${JSON.stringify(name)};`).join('\n')

      // Appended, not prepended: an import declaration is hoisted wherever it sits, and every
      // line and column of the module keeps its position.
      return { code: `${code}\n${imports}\n`, map: null }
    }
  }
}

/**
 * Generate Rollup build options for the entire application.
*/
const rollupBuildConfig = defineConfig({
  input: 'app/**/*.ts',
  context: 'globalThis',
  external: isUnresolvableOptionalPeer,
  output: {
    format: 'es',
    file: 'dist/app.mjs',
    // A server artefact is one file, so a dynamic `import()` anywhere in the app (lazy i18n
    // catalogs, a conditionally-loaded driver) otherwise fails the build with "when building
    // multiple chunks, the output.dir option must be used". Inlining keeps the single artefact and
    // still defers evaluation to the moment the import is awaited.
    inlineDynamicImports: true
  },
  plugins: [
    multiEntry(),
    nodeExternals(), // Must always be before `nodeResolve()`.
    nodeResolve({
      extensions: ['.js', '.mjs', '.ts', '.json'],
      exportConditions: ['node', 'import', 'require', 'default']
    }),
    json(),
    commonjs({ include: /node_modules/, transformMixedEsModules: true }),
    babel({
      babelrc: false,
      configFile: false,
      babelHelpers: 'bundled',
      extensions: ['.js', '.mjs', '.ts'],
      presets: [
        ['@babel/preset-env', {
          targets: { node: '20' },
          bugfixes: true,
          modules: false,
          useBuiltIns: false
        }],
        '@babel/preset-typescript'
      ],
      // Decorators (TC39 2023-11) must run before the class-feature transforms. The class
      // property/static-block/private-method transforms are listed explicitly so static
      // properties, static blocks and private members are lowered deterministically —
      // independent of the preset-env target — which keeps decorated classes correct across
      // ES5/ES6 outputs instead of relying on the runtime's native class-feature support.
      plugins: [
        ['@babel/plugin-proposal-decorators', { version: '2023-11' }],
        '@babel/plugin-transform-class-static-block',
        '@babel/plugin-transform-class-properties',
        '@babel/plugin-transform-private-methods'
      ]
    })
  ],
  onwarn: onwarnSkipVendorCycles
})

/**
 * Generate Rollup bundle options for the entire application.
*/
const rollupBundleConfig = defineConfig({
  input: 'app/**/*.ts',
  context: 'globalThis',
  external: isUnresolvableOptionalPeer,
  output: {
    format: 'es',
    file: 'dist/app.mjs',
    // A server artefact is one file, so a dynamic `import()` anywhere in the app (lazy i18n
    // catalogs, a conditionally-loaded driver) otherwise fails the build with "when building
    // multiple chunks, the output.dir option must be used". Inlining keeps the single artefact and
    // still defers evaluation to the moment the import is awaited.
    inlineDynamicImports: true
  },
  plugins: [
    nodeExternals({ deps: false }), // Must always be before `nodeResolve()`.
    nodeResolve({
      extensions: ['.js', '.mjs', '.ts', '.json'],
      exportConditions: ['node', 'import', 'require', 'default']
    }),
    json(),
    commonjs({ include: /node_modules/, transformMixedEsModules: true }),
    lazyPackagesFirst() // After `commonjs()`: it reads the converted source.
  ],
  onwarn: onwarnSkipVendorCycles
})

export { rollupBuildConfig, rollupBundleConfig }
