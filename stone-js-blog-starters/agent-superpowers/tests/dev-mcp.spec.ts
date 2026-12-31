import { join } from 'node:path'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { existsSync, rmSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

/**
 * `stone mcp`, the server your coding agent starts, driven the way an agent drives it.
 *
 * The client is the official MCP SDK's and the transport is stdio: the test spawns `stone mcp` as a
 * child process and talks JSON-RPC to its standard input and output, exactly what an agent does with
 * the entry `npx stone mcp --init` writes to `.mcp.json`. Nothing here is mocked.
 *
 * It does touch the project: it removes `.stone/app-context.json` before the first test, and the last
 * group starts `stone dev` on a free port so the app publishes that file for real, then stops it.
 */
const root = fileURLToPath(new URL('..', import.meta.url))
const cli = join(root, 'node_modules', '@stone-js', 'cli', 'bin', 'stone.mjs')
const snapshot = join(root, '.stone', 'app-context.json')

const KNOWLEDGE_TOOLS = ['stone_search', 'stone_concept', 'stone_modules', 'stone_best_practices', 'stone_gaps', 'stone_brief']
const APP_TOOLS = ['stone_describes', 'stone_app', 'stone_routes', 'stone_commands', 'stone_adapters', 'stone_providers', 'stone_kernel', 'stone_key_routes', 'stone_config']
const CHECK_TOOLS = ['stone_check']

/** Start `stone mcp` and connect to it as an agent would. */
const connect = async (): Promise<Client> => {
  const client = new Client({ name: 'agent-superpowers-test', version: '0.0.0' })
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli, 'mcp', '--quiet'], cwd: root, stderr: 'ignore' }))
  return client
}

/** Call a tool and read what it answers: the JSON its text carries, or the text itself. */
const ask = async (client: Client, name: string, args: Record<string, unknown> = {}): Promise<any> => {
  const result = await client.callTool({ name, arguments: args }) as { content: Array<{ text: string }>, isError?: boolean }

  expect(result.isError).toBeUndefined()

  const { text } = result.content[0]

  try { return JSON.parse(text) } catch { return text }
}

const freePort = async (): Promise<number> => await new Promise((resolve, reject) => {
  const probe = createServer()
  probe.once('error', reject)
  probe.listen(0, () => {
    const { port } = probe.address() as AddressInfo
    probe.close(() => resolve(port))
  })
})

describe('stone mcp, before the app has ever run', () => {
  let client: Client

  beforeAll(async () => {
    rmSync(snapshot, { force: true })
    client = await connect()
  }, 30_000)

  afterAll(async () => { await client.close() })

  it('serves the framework knowledge, a read-only view of the app, and your own tool', async () => {
    const { tools } = await client.listTools()

    expect(tools.map((tool) => tool.name).sort()).toEqual([...KNOWLEDGE_TOOLS, ...APP_TOOLS, ...CHECK_TOOLS, 'project_notes'].sort())
  })

  it('answers project_notes from stone.config.mjs, in the stone mcp process', async () => {
    const notes = await ask(client, 'project_notes')

    expect(notes.stack).toContain('Stone.js')
    expect(notes.tip).toContain('stone dev')
  })

  it('looks the framework up by keyword', async () => {
    const found = await ask(client, 'stone_search', { query: 'adapter' })

    expect(found.length).toBeGreaterThan(0)
  })

  it('says it cannot yet see this app, rather than pretending', async () => {
    const describes = await ask(client, 'stone_describes')
    const routes = await ask(client, 'stone_routes')

    expect(describes.source).toBe('console-boot')
    expect(JSON.stringify(routes)).not.toContain('/tasks')
  })
})

describe('stone mcp, after the app has run under stone dev', () => {
  let dev: ChildProcess | undefined
  let client: Client
  let port: number

  const stopDev = async (): Promise<void> => {
    if (dev?.pid === undefined) { return }

    const group = -dev.pid
    const gone = (): boolean => { try { process.kill(group, 0); return false } catch { return true } }

    // What Ctrl+C does in a terminal: `stone dev` runs the server as a child of its own, so signal the
    // whole process group this test created, and make sure the server left with it.
    try { process.kill(group, 'SIGINT') } catch {}

    const deadline = Date.now() + 10_000
    while (!gone() && Date.now() < deadline) { await new Promise((resolve) => setTimeout(resolve, 100)) }
    if (!gone()) { process.kill(group, 'SIGKILL') }
  }

  beforeAll(async () => {
    rmSync(snapshot, { force: true })
    port = await freePort()
    dev = spawn(process.execPath, [cli, 'dev'], {
      cwd: root,
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, PORT: String(port), NODE_ENV: 'development' }
    })

    // Ready when the app answers: by then it has started, and a started app has published its context.
    const deadline = Date.now() + 60_000
    while (Date.now() < deadline) {
      const up = await fetch(`http://localhost:${port}/tasks`).then((response) => response.ok, () => false)
      if (up && existsSync(snapshot)) { break }
      await new Promise((resolve) => setTimeout(resolve, 250))
    }

    client = await connect()
  }, 90_000)

  afterAll(async () => {
    await client?.close()
    await stopDev()
    rmSync(snapshot, { force: true })
  }, 30_000)

  it('serves the app it describes', async () => {
    const response = await fetch(`http://localhost:${port}/tasks`)

    expect(response.status).toBe(200)
    expect(Array.isArray(await response.json())).toBe(true)
  })

  it('now describes the running app, from the file it published', async () => {
    const describes = await ask(client, 'stone_describes')

    expect(describes).toMatchObject({ source: 'running-app', name: 'agent-superpowers', platform: 'node_http', file: join('.stone', 'app-context.json') })
  })

  it('lists the app: its name, platform and its routes', async () => {
    const app = await ask(client, 'stone_app')
    const routes = await ask(client, 'stone_routes')
    const config = await ask(client, 'stone_config', { key: 'stone.name' })

    expect(app).toMatchObject({ name: 'agent-superpowers', platform: 'node_http' })
    expect(app.counts.routes).toBeGreaterThanOrEqual(2)
    expect(routes).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: '/tasks', method: 'GET', handler: 'TaskController@list' }),
      expect.objectContaining({ path: '/tasks', method: 'POST', handler: 'TaskController@create' }),
      expect.objectContaining({ path: '/mcp', method: 'POST' })
    ]))
    expect(config).toBe('agent-superpowers')
  })
})
