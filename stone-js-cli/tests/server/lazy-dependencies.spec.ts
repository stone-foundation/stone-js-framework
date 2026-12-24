import { rollup } from 'rollup'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { join, dirname, sep } from 'node:path'
import { rollupBundleConfig } from '../../src/server/rollup-config'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

/**
 * Behavioural tests of the bundle step, with the real Rollup and real packages on disk.
 *
 * The fixture mirrors the shape that broke in production: an adapter package that loads a
 * CommonJS dependency lazily (`await import('lazy-socket')`, exactly how `@stone-js/node-ws-adapter`
 * loads `ws`) and an entry that awaits the application at the top level (the generated
 * `server.mjs` does `await stoneApp(...).run()`). The bundle is then run with Node, because the
 * defect is about the order in which the single output file evaluates its modules.
 */

let root: string

const write = (path: string, content: string): void => {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), content)
}

/**
 * Bundle `entry.mjs` of the fixture with the CLI's real bundle configuration, then run the result.
 *
 * @param overrides - Rollup options to merge over the CLI's bundle config (for example `external`).
 * @returns The bundle source, and what the process printed.
 */
const bundleAndRun = async (overrides: Record<string, unknown> = {}): Promise<{ code: string, stdout: string }> => {
  const file = join(root, 'dist', 'server.mjs')
  const bundle = await rollup({ ...rollupBundleConfig, ...overrides, input: join(root, 'entry.mjs') })
  await bundle.write({ format: 'es', file, inlineDynamicImports: true })
  await bundle.close()

  return {
    code: readFileSync(file, 'utf-8'),
    stdout: execFileSync(process.execPath, [file], { encoding: 'utf-8' })
  }
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stone-cli-lazy-'))

  // A CommonJS package with an ESM facade, as `ws` is published.
  write('node_modules/lazy-socket/package.json', JSON.stringify({
    name: 'lazy-socket',
    version: '1.0.0',
    main: 'index.js',
    exports: { '.': { import: './wrapper.mjs', require: './index.js' } }
  }))
  write('node_modules/lazy-socket/index.js', `
    'use strict'
    const { Server } = require('./lib/server.js')
    module.exports = { Server }
  `)
  write('node_modules/lazy-socket/lib/server.js', `
    class Server { get kind () { return 'socket-server' } }
    module.exports = { Server }
  `)
  write('node_modules/lazy-socket/wrapper.mjs', `
    import socket from './index.js'
    export const Server = socket.Server
    export default socket
  `)

  // The adapter that loads it lazily, flagged side-effect free like the @stone-js/* packages.
  write('node_modules/socket-adapter/package.json', JSON.stringify({
    name: 'socket-adapter', version: '1.0.0', type: 'module', sideEffects: false, main: 'index.js'
  }))
  write('node_modules/socket-adapter/index.js', `
    const resolveServer = (mod) => mod?.Server ?? mod?.default?.Server ?? mod?.default ?? mod
    export async function start () {
      const Server = await import('lazy-socket').then(resolveServer)
      return new Server()
    }
  `)

  write('entry.mjs', `
    import { start } from 'socket-adapter'
    export const server = await start()
    console.log('constructed ' + server.kind)
  `)
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('lazily imported dependencies in the server bundle', () => {
  it('evaluates a lazily imported CommonJS package before the entry awaits the application', async () => {
    const { stdout } = await bundleAndRun()

    expect(stdout.trim()).toBe('constructed socket-server')
  })

  it('does not need the package listed as external to work', async () => {
    // The documented workaround was `external: ['ws']`. A bundle that needs no workaround must
    // still contain the package, and still run without it installed beside the output.
    const { code } = await bundleAndRun()

    expect(code).toContain('socket-server')
    expect(code).not.toMatch(/import\(['"]lazy-socket['"]\)/)
  })

  it('leaves a package the project marked external as a real dynamic import', async () => {
    // Externals are loaded from node_modules at runtime. Nothing is hoisted or inlined for them,
    // otherwise a package the bundle cannot contain would become a hard startup dependency.
    write('node_modules/lazy-socket/node-only.txt', 'present on disk at runtime')

    const file = join(root, 'dist', 'server.mjs')
    const bundle = await rollup({
      ...rollupBundleConfig,
      external: ['lazy-socket'],
      input: join(root, 'entry.mjs')
    })
    await bundle.write({ format: 'es', file, inlineDynamicImports: true })
    await bundle.close()

    const code = readFileSync(file, 'utf-8')
    expect(code).toMatch(/import\(['"]lazy-socket['"]\)/)
    expect(code).not.toMatch(/^import ['"]lazy-socket['"]/m)
    expect(code).not.toContain('socket-server')
  })

  it('does not turn a package that is absent at build time into a static import', async () => {
    // An optional peer the project did not install: Rollup cannot resolve it, so the `import()`
    // stays lazy and keeps its own catch. The app starts and reports the absence only when asked.
    write('node_modules/socket-adapter/index.js', `
      export async function start () {
        const loaded = await import('not-installed-anywhere').then(() => 'loaded', () => 'missing')
        return { kind: 'optional peer ' + loaded }
      }
    `)

    const { stdout } = await bundleAndRun()

    expect(stdout.trim()).toBe('constructed optional peer missing')
  })

  it('leaves every other dynamic import as it was', async () => {
    // A Node built-in, a computed specifier and the entry's own relative module are not third-party
    // packages to hoist: they keep the behaviour they always had.
    write('local.mjs', "export const kind = 'local'")
    write('node_modules/socket-adapter/index.js', `
      export async function start () {
        const name = ['node', 'path'].join(':')
        const { EOL } = await import('node:os')
        const { sep } = await import(name)
        return { kind: ['adapter', EOL.length, sep].join(' ') }
      }
    `)
    write('entry.mjs', `
      import { start } from 'socket-adapter'
      const { kind: local } = await import('./local.mjs')
      export const server = await start()
      console.log('constructed ' + local + ' ' + server.kind)
    `)

    const { code, stdout } = await bundleAndRun()

    expect(stdout.trim()).toBe(`constructed local adapter 1 ${sep}`)
    expect(code).toMatch(/import\(['"]node:os['"]\)/)
    expect(code).toMatch(/import\(name\)/)
  })

  it('leaves a syntax error to Rollup, which reports it against the file', async () => {
    // The entry is not under node_modules, so `commonjs()` never parses it first: the plugin is
    // the first to meet the broken source and must not swallow or replace the failure.
    write('entry.mjs', "export const server = await import('lazy-socket' +")

    await expect(bundleAndRun()).rejects.toThrow(/entry\.mjs/)
  })
})
