import vm from 'node:vm'
import { rollup, type OutputChunk } from 'rollup'
import { tmpdir } from 'node:os'
import { builtinModules } from 'node:module'
import nodeResolve from '@rollup/plugin-node-resolve'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { generatedModule } from '../../src/cli'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'

/**
 * What a browser downloads when an application carries the module the CLI plugin injects.
 *
 * `stone dev` joins `plugins/mcp-dev-context.mjs` to the modules of EVERY entry the build generates,
 * the one a browser loads included, and that module imports the package. The package is a Node tool: it
 * reads and writes files, spawns processes and speaks MCP over a pipe. Before it had a `browser` export
 * condition, a bundler followed the import into all of it, and a React application died before its first
 * render with `(0, import_node_path.join) is not a function` (SJ-67). A unit test of the plugin cannot see
 * it: only what a bundler keeps shows it.
 *
 * This bundles that module the way a browser build does (the `browser` export condition, nothing else
 * from Node) and lists what the bundle still imports. A bundle that imports a Node builtin, the MCP SDK or
 * the CLI cannot run in a page.
 *
 * It needs the package built (`pnpm --filter @stone-js/mcp-dev run build`), because it resolves the package
 * through its `exports`, as an application does.
 */
const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

/** What a page can never run: a Node builtin, or a package that exists to run on Node. */
const isNodeOnly = (specifier: string): boolean => {
  return specifier.startsWith('node:') ||
    builtinModules.includes(specifier.split('/')[0]) ||
    /^(@modelcontextprotocol\/|@stone-js\/cli$|vite$|rollup$|yargs)/.test(specifier)
}

/** A project that depends on the package the way an application does: through `node_modules`. */
const createProject = (): string => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mcp-dev-browser-')))

  mkdirSync(join(dir, 'node_modules/@stone-js'), { recursive: true })
  symlinkSync(PACKAGE_ROOT, join(dir, 'node_modules/@stone-js/mcp-dev'))
  mkdirSync(join(dir, 'plugins'))
  // The module exactly as the plugin writes it, and an entry that joins it to the modules the way
  // `injectPluginModules` of the CLI does.
  writeFileSync(join(dir, 'plugins/mcp-dev-context.mjs'), generatedModule())
  writeFileSync(join(dir, 'entry.mjs'), [
    "import * as __stonePlugin0 from './plugins/mcp-dev-context.mjs'",
    'export const modules = [].concat(Object.values(__stonePlugin0))',
    ''
  ].join('\n'))

  return dir
}

/** What a bundler keeps of an entry for a browser: the code, the files it holds and every module it still imports. */
const bundleForBrowser = async (dir: string): Promise<{ code: string, files: string[], imports: string[] }> => {
  const bundle = await rollup({
    input: join(dir, 'entry.mjs'),
    onwarn: () => {},
    // Third-party code is not followed: what matters is which of it the bundle asks for.
    external: (id, _importer, resolved) => !resolved && !id.startsWith('.') && !isAbsolute(id) && id !== '@stone-js/mcp-dev',
    plugins: [nodeResolve({ exportConditions: ['browser', 'import', 'default'], preferBuiltins: false })]
  })
  const { output } = await bundle.generate({ format: 'iife', name: 'application' })
  await bundle.close()
  const chunks = output.filter((item): item is OutputChunk => item.type === 'chunk')

  return {
    code: chunks[0].code,
    files: chunks.flatMap((chunk) => chunk.moduleIds),
    imports: [...new Set(chunks.flatMap((chunk) => chunk.imports))]
  }
}

describe('the module the plugin injects, bundled for a browser', () => {
  const projects: string[] = []

  beforeAll(() => {
    // A missing build is not a reason to skip: a test that quietly does not run is how this went unseen.
    if (!existsSync(join(PACKAGE_ROOT, 'dist/index.js'))) {
      throw new Error('dist/index.js is missing: build the package first (pnpm --filter @stone-js/mcp-dev run build).')
    }
  })

  afterAll(() => projects.forEach((dir) => rmSync(dir, { recursive: true, force: true })))

  it('imports no Node builtin, no MCP SDK and no CLI', async () => {
    const dir = createProject()
    projects.push(dir)

    const { imports } = await bundleForBrowser(dir)

    expect(imports.filter(isNodeOnly), `the bundle imports: ${imports.join(', ')}`).toEqual([])
  })

  it('takes nothing of the package but its browser entry', async () => {
    const dir = createProject()
    projects.push(dir)

    const { files } = await bundleForBrowser(dir)
    const ofThePackage = files.filter((file) => file.startsWith(PACKAGE_ROOT)).map((file) => file.slice(PACKAGE_ROOT.length + 1))

    expect(ofThePackage).toEqual(['dist/browser.js'])
  })

  it('starts in a page, where there is no process and no module loader', async () => {
    const dir = createProject()
    projects.push(dir)

    const { code } = await bundleForBrowser(dir)

    // A fresh context holds none of Node's globals: this is the page the bundle is loaded in.
    const application = vm.runInNewContext(`${code}\napplication`, {}) as {
      modules: Array<{ stone: { lifecycleHooks: { onStart: Array<(context: unknown) => unknown> } } }>
    }
    const [{ stone: { lifecycleHooks } }] = application.modules

    expect(lifecycleHooks.onStart).toHaveLength(1)
    expect(() => lifecycleHooks.onStart[0]({ blueprint: { get: () => undefined } })).not.toThrow()
  })
})
