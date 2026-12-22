import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'

/**
 * `stone mcp` is a stdio server: its standard output is the JSON-RPC channel, and the client reads it
 * line by line. These tests run the real thing, the CLI binary with this package's plugin installed
 * in a real project directory, and read back exactly what the process wrote.
 *
 * They need the built packages (`dist`): the process is the shipped artifact, not the sources.
 *   pnpm --filter @stone-js/mcp-dev... --filter @stone-js/cli... run build
 */

const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const CLI_ROOT = realpathSync(join(PACKAGE_ROOT, 'node_modules', '@stone-js', 'cli'))
const ZOD_ROOT = realpathSync(join(PACKAGE_ROOT, 'node_modules', 'zod'))

/** Lift the project's dependencies the way an installed project has them: `node_modules` links. */
const makeProject = (files: Record<string, string> = {}): string => {
  const dir = mkdtempSync(join(tmpdir(), 'stone-mcp-stdio-'))
  const link = (name: string, target: string): void => {
    mkdirSync(dirname(join(dir, 'node_modules', name)), { recursive: true })
    symlinkSync(target, join(dir, 'node_modules', name), 'dir')
  }

  writeFileSync(join(dir, 'package.json'), JSON.stringify({
    name: 'stdio-probe',
    type: 'module',
    dependencies: { '@stone-js/core': '*' },
    devDependencies: { '@stone-js/cli': '*', '@stone-js/mcp-dev': '*' }
  }))
  link('@stone-js/cli', CLI_ROOT)
  link('@stone-js/mcp-dev', PACKAGE_ROOT)
  link('zod', ZOD_ROOT)
  Object.entries(files).forEach(([name, content]) => writeFileSync(join(dir, name), content))

  return dir
}

interface Exchange {
  /** Every byte the process wrote on its standard output. */
  stdout: string
  /** Every byte it wrote on its standard error. */
  stderr: string
  /** The JSON-RPC replies it sent, by request id. */
  replies: Map<number, any>
}

/** Whether a line of output is a JSON-RPC message: what a client can parse. */
const isJsonRpc = (line: string): boolean => {
  try {
    return JSON.parse(line)?.jsonrpc === '2.0'
  } catch {
    return false
  }
}

/**
 * Run `stone <args>` in a project, write the given JSON-RPC requests on its standard input and wait
 * until every one of them has been answered, then stop the process (the one started here).
 */
const run = async (project: string, args: string[], requests: Array<Record<string, unknown>> = []): Promise<Exchange> => {
  const child = spawn(process.execPath, [join(CLI_ROOT, 'bin', 'stone.mjs'), ...args], {
    cwd: project,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' }
  })
  const replies = new Map<number, any>()
  const awaited = requests.filter((request) => request.id !== undefined).map((request) => request.id as number)
  let stdout = ''
  let stderr = ''
  let seen = 0

  const finished = new Promise<void>((resolveDone) => {
    const settle = (): void => {
      const lines = stdout.split('\n').filter((line) => line.length > 0)
      lines.slice(seen).forEach((line) => {
        if (isJsonRpc(line)) { replies.set(JSON.parse(line).id, JSON.parse(line)) }
      })
      seen = lines.length
      // With nothing to wait for (a command that just runs), the end of the process is the signal.
      if (awaited.length > 0 && awaited.every((id) => replies.has(id))) { resolveDone() }
    }
    child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString('utf8'); settle() })
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8') })
    child.on('exit', () => resolveDone())
  })

  // The requests are written at once: the pipe holds them until the server starts reading.
  requests.forEach((request) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...request })}\n`))
  if (requests.length === 0) { child.stdin.end() }

  try {
    await Promise.race([finished, new Promise<void>((_resolve, reject) => setTimeout(() => reject(new Error(`stone ${args.join(' ')} did not answer in time.\nstdout: ${stdout}\nstderr: ${stderr}`)), 45_000))])
  } finally {
    child.kill('SIGTERM')
  }
  await new Promise<void>((resolveExit) => child.exitCode !== null ? resolveExit() : child.once('exit', () => resolveExit()))

  return { stdout, stderr, replies }
}

const initialize = {
  id: 1,
  method: 'initialize',
  params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'stdio-probe', version: '0.0.0' } }
}
const initialized = { method: 'notifications/initialized' }

describe('stone mcp over stdio', () => {
  const projects: string[] = []
  const project = (files?: Record<string, string>): string => {
    const dir = makeProject(files)
    projects.push(dir)
    return dir
  }

  beforeAll(() => {
    // A missing build is not a reason to skip: a test that quietly does not run is how this went unseen.
    for (const built of [join(CLI_ROOT, 'dist', 'index.js'), join(PACKAGE_ROOT, 'dist', 'cli.js')]) {
      if (!existsSync(built)) { throw new Error(`${built} is missing: build the packages first (pnpm --filter @stone-js/mcp-dev... --filter @stone-js/cli... run build).`) }
    }
  })

  afterAll(() => projects.forEach((dir) => rmSync(dir, { recursive: true, force: true })))

  it('writes nothing but JSON-RPC on standard output', async () => {
    // The MCP client reads stdout one line at a time and parses each as a message. A banner, a
    // progress line or a greeting in front of the first message is a parse error at best, and at worst
    // a client that gives up on a server it has not yet spoken to.
    const { stdout, replies } = await run(project(), ['mcp'], [initialize, initialized, { id: 2, method: 'tools/list' }])

    const lines = stdout.split('\n').filter((line) => line.length > 0)
    expect(lines.filter((line) => !isJsonRpc(line))).toEqual([])
    expect(stdout.startsWith('{')).toBe(true)
    expect(replies.get(1).result.serverInfo.name).toBe('stone-mcp-dev')
    expect(replies.get(2).result.tools.map((tool: { name: string }) => tool.name)).toContain('stone_brief')
  }, 60_000)

  it('writes nothing but JSON-RPC under its alias, and with --quiet', async () => {
    for (const args of [['m'], ['mcp', '--quiet']]) {
      const { stdout } = await run(project(), args, [initialize])

      expect(stdout.split('\n').filter((line) => line.length > 0 && !isJsonRpc(line))).toEqual([])
    }
  }, 120_000)

  it('keeps its activity log on standard error, away from the protocol', async () => {
    const { stdout, stderr } = await run(project(), ['mcp'], [initialize])

    expect(stderr).toContain('tools ready on stdio')
    expect(stdout).not.toContain('tools ready on stdio')
  }, 60_000)

  it('still lets every other command greet with the banner, once', async () => {
    // Declaring a command's stdout reserved must not silence the CLI's signature everywhere else.
    const { stdout } = await run(project(), ['cache-clear'])

    expect(stdout.match(/The continuum framework/g)).toHaveLength(1)
  }, 60_000)

  it('serves a tool whose arguments are described by a Zod schema declared in stone.config.mjs', async () => {
    // The configuration file is merged into the builder's defaults. A Zod schema is an instance of a
    // class, and a merge that rebuilds objects as plain copies turns it into something the MCP SDK no
    // longer recognises as a schema, so the server refused to start.
    const config = `
      import { z } from 'zod'
      import { defineBuilderConfig } from '@stone-js/cli'

      export default defineBuilderConfig({
        mcpDev: {
          name: 'schema-probe',
          tools: [{
            name: 'greet',
            description: 'Greet someone by name',
            inputSchema: { who: z.string().describe('Who to greet') },
            handler: ({ who }) => \`hello \${who}\`
          }]
        }
      })
    `
    const { replies, stderr } = await run(project({ 'stone.config.mjs': config }), ['mcp'], [
      initialize,
      initialized,
      { id: 2, method: 'tools/list' },
      { id: 3, method: 'tools/call', params: { name: 'greet', arguments: { who: 'Mr Stone' } } }
    ])

    expect(stderr).not.toContain('inputSchema must be a Zod schema')
    const greet = replies.get(2).result.tools.find((tool: { name: string }) => tool.name === 'greet')
    expect(greet.inputSchema.properties.who).toMatchObject({ type: 'string', description: 'Who to greet' })
    expect(replies.get(3).result.content[0].text).toBe('hello Mr Stone')
  }, 60_000)
})
