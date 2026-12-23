import ts from 'typescript'
import { tmpdir } from 'node:os'
import { createServer } from 'node:net'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'

/**
 * The plugin, through the real CLI, against a real application.
 *
 * Nothing in the build is replaced: `stone build` runs as a child process in a scratch project, loads the
 * plugin from `stone.config.mjs` (compiled from `src/cli.ts`, so this tests the source and not a stale
 * `dist/`), runs its `onPrepare` through the CLI's own plugin runner, and bundles with the CLI's own Rollup
 * pipeline. The test then starts the `dist/server.mjs` it produced and talks to it over HTTP.
 *
 * The defect this guards: with a document present, a build of a backend application died with
 * `.stone/plugins/openapi-types.ts (1:7): Expected '{', got 'interface'`, because the plugin handed a
 * TypeScript module of pure declarations to a bundle step that only parses JavaScript.
 */

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const tscBin = join(dirname(createRequire(import.meta.url).resolve('typescript/package.json')), 'bin', 'tsc')
const cliRoot = join(dirname(createRequire(import.meta.url).resolve('@stone-js/cli')), '..')
const cliBin = join(cliRoot, 'bin', 'stone.mjs')

const DOCUMENT = {
  openapi: '3.0.3',
  info: { title: 'Tasks', version: '1.0.0' },
  paths: {
    '/tasks': {
      get: {
        responses: {
          200: {
            description: 'The tasks',
            content: {
              'application/json': {
                schema: { type: 'array', items: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } } }
              }
            }
          }
        }
      }
    }
  }
}

const PACKAGE_JSON = {
  name: 'openapi-build-fixture',
  private: true,
  type: 'module',
  dependencies: { '@stone-js/core': '*', '@stone-js/node-http-adapter': '*' },
  devDependencies: { '@stone-js/cli': '*' }
}

const TYPESCRIPT_APPLICATION = `
import type { paths } from '../.stone/plugins/openapi-types'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { IEventHandler, IncomingEvent, StoneApp } from '@stone-js/core'

type Tasks = paths['/tasks']['get']['responses'][200]['content']['application/json']

@NodeHttp({ default: true })
@StoneApp({ name: 'openapi-build-fixture' })
export class Application implements IEventHandler<IncomingEvent> {
  handle (): Tasks {
    return [{ id: 'write-the-contract' }]
  }
}
`

const JAVASCRIPT_APPLICATION = `
import { NodeHttp } from '@stone-js/node-http-adapter'
import { StoneApp } from '@stone-js/core'

@NodeHttp({ default: true })
@StoneApp({ name: 'openapi-build-fixture' })
export class Application {
  handle () {
    return [{ id: 'write-the-contract' }]
  }
}
`

let project: string
let children: ChildProcess[]

/**
 * Give the project a `node_modules` made of links to what the workspace already installed: this package's
 * dependencies (`@stone-js/*` resolve exactly as in the workspace) and the CLI's own, because the build
 * resolves its Babel presets from the project, where a real application has them installed.
 */
const linkDependencies = (): void => {
  const modules = join(project, 'node_modules')
  mkdirSync(modules)

  for (const source of [join(packageRoot, 'node_modules'), join(cliRoot, 'node_modules')]) {
    for (const entry of readdirSync(source).filter((name) => !name.startsWith('.'))) {
      if (!entry.startsWith('@')) {
        if (!existsSync(join(modules, entry))) { symlinkSync(join(source, entry), join(modules, entry), 'junction') }
        continue
      }
      mkdirSync(join(modules, entry), { recursive: true })
      for (const scoped of readdirSync(join(source, entry))) {
        if (!existsSync(join(modules, entry, scoped))) { symlinkSync(join(source, entry, scoped), join(modules, entry, scoped), 'junction') }
      }
    }
  }
}

/**
 * A scratch project with the plugin compiled next to it and registered the way any package registers a plugin.
 */
const scaffold = (language: 'typescript' | 'javascript', withDocument: boolean): void => {
  writeFileSync(join(project, 'package.json'), JSON.stringify(PACKAGE_JSON, null, 2))
  linkDependencies()

  const plugin = ts.transpileModule(readFileSync(join(packageRoot, 'src', 'cli.ts'), 'utf-8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
  }).outputText
  writeFileSync(join(project, 'openapi-plugin.mjs'), plugin)
  writeFileSync(join(project, 'stone.config.mjs'), `
import { defineBuilderConfig } from '@stone-js/cli'
import { openapiCliPlugin } from './openapi-plugin.mjs'

export default defineBuilderConfig({ autoDiscoverPlugins: false, plugins: [openapiCliPlugin()] })
`)

  mkdirSync(join(project, 'app'))
  if (language === 'typescript') {
    writeFileSync(join(project, 'tsconfig.json'), JSON.stringify({
      compilerOptions: { strict: true, target: 'esnext', module: 'esnext', moduleResolution: 'bundler', experimentalDecorators: true, isolatedModules: true, noEmit: true }
    }))
    writeFileSync(join(project, 'app', 'Application.ts'), TYPESCRIPT_APPLICATION)
  } else {
    writeFileSync(join(project, 'app', 'Application.js'), JAVASCRIPT_APPLICATION)
  }

  if (withDocument) {
    mkdirSync(join(project, '.stone'))
    writeFileSync(join(project, '.stone', 'openapi.json'), JSON.stringify(DOCUMENT))
  }
}

/**
 * Run a command to its end, or fail the test with what it printed when it does not end in time.
 */
const run = async (args: string[], deadline = 90_000): Promise<{ code: number | null, output: string }> => {
  const child = spawn(process.execPath, args, { cwd: project, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, FORCE_COLOR: '0' } })
  children.push(child)
  let output = ''
  child.stdout.on('data', (chunk) => { output += String(chunk) })
  child.stderr.on('data', (chunk) => { output += String(chunk) })

  return await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error(`\`node ${args.join(' ')}\` did not finish within ${deadline}ms. Output so far:\n${output}`))
    }, deadline)
    child.on('exit', (code) => { clearTimeout(timer); resolve({ code, output }) })
  })
}

const freePort = async (): Promise<number> => await new Promise((resolve, reject) => {
  const probe = createServer()
  probe.once('error', reject)
  probe.listen(0, '127.0.0.1', () => {
    const { port } = probe.address() as { port: number }
    probe.close(() => resolve(port))
  })
})

/**
 * Start the built server and wait, with a deadline, for it to answer.
 */
const answerFromBuiltServer = async (): Promise<{ status: number, body: unknown }> => {
  const port = await freePort()
  const child = spawn(process.execPath, [join(project, 'dist', 'server.mjs')], {
    cwd: project,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', FORCE_COLOR: '0' }
  })
  children.push(child)
  let output = ''
  child.stdout.on('data', (chunk) => { output += String(chunk) })
  child.stderr.on('data', (chunk) => { output += String(chunk) })

  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) { throw new Error(`The built server exited with ${child.exitCode}:\n${output}`) }
    try {
      const response = await fetch(`http://127.0.0.1:${port}/tasks`)
      return { status: response.status, body: await response.json() }
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
  }
  throw new Error(`The built server did not answer within 30s:\n${output}`)
}

beforeEach(() => {
  project = mkdtempSync(join(tmpdir(), 'stone-openapi-build-'))
  children = []
})

afterEach(() => {
  // Only the processes this test started.
  for (const child of children) { if (child.exitCode === null) { child.kill('SIGKILL') } }
  rmSync(project, { recursive: true, force: true })
})

describe('openapiCliPlugin in a real `stone build`', () => {
  it.each([
    ['TypeScript', 'typescript'],
    ['JavaScript, with no tsconfig at all', 'javascript']
  ] as const)('builds a backend %s application when an OpenAPI document is present, and the server it built answers', async (_name, language) => {
    scaffold(language, true)

    const build = await run([cliBin, 'build'])

    expect(build.output).not.toMatch(/Expected '\{'|PARSE_ERROR/)
    expect(build.code, build.output).toBe(0)
    expect(existsSync(join(project, 'dist', 'server.mjs'))).toBe(true)
    // The point of the plugin is still delivered: the types are there for the application to import.
    expect(readFileSync(join(project, '.stone', 'plugins', 'openapi-types.ts'), 'utf-8')).toContain('"/tasks"')

    expect(await answerFromBuiltServer()).toEqual({ status: 200, body: [{ id: 'write-the-contract' }] })

    if (language === 'typescript') {
      // And the application's own code can use them: `import type { paths } from '../.stone/plugins/openapi-types'`.
      const check = await run([tscBin, '--noEmit', '-p', 'tsconfig.json'])
      expect(check.output).toBe('')
      expect(check.code).toBe(0)
    }
  }, 180_000)

  it('builds the same application when there is no document to read', async () => {
    scaffold('javascript', false)

    const build = await run([cliBin, 'build'])

    expect(build.code, build.output).toBe(0)
    expect(existsSync(join(project, '.stone', 'plugins', 'openapi-types.ts'))).toBe(false)
    expect(await answerFromBuiltServer()).toEqual({ status: 200, body: [{ id: 'write-the-contract' }] })
  }, 180_000)
})
