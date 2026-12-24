import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import { createIntrospectionTools } from '../src/introspection'
import { publishAppContext, readAppContext } from '../src/appContext'
import { bootTasksApp } from './support/tasksApp'

const call = (tools: any[], name: string, args: Record<string, unknown> = {}): any => tools.find((tool) => tool.name === name).handler(args)

/** What a tool answers when it reads this blueprint, with nothing published (a console boot). */
const consoleBoot = (running: { blueprint: any, root: string }, name: string, args: Record<string, unknown> = {}): any =>
  call(createIntrospectionTools(running.blueprint, `${running.root}-nothing-published`), name, args)

describe('stone_describes, which tells an agent what to trust', () => {
  it('does not call a console boot accurate: it says which answers hold on every platform and which do not', async () => {
    // The same application, booted as `node_http` and as `node_console`: the only way to know which
    // tools answer the same is to ask both. The labels are checked against that, not against memory.
    const http = await bootTasksApp('node_http')
    const cli = await bootTasksApp('node_console')

    try {
      const describes = consoleBoot(cli, 'stone_describes')
      const answer = (running: typeof http, name: string): string =>
        JSON.stringify(consoleBoot(running, name, name === 'stone_config' ? { key: 'stone.kernel' } : {}))

      expect(describes.source).toBe('console-boot')
      expect(describes).not.toHaveProperty('accurate')
      expect(describes.platformIndependent.length).toBeGreaterThan(0)

      for (const name of describes.platformIndependent) {
        expect(answer(http, name), `${String(name)} must not depend on the platform`).toBe(answer(cli, name))
      }
      for (const name of Object.keys(describes.platformDependent)) {
        expect(answer(http, name), `${name} must differ between platforms`).not.toBe(answer(cli, name))
      }

      // Nothing is left unlabelled, and nothing is labelled twice.
      const labelled = [...describes.platformIndependent, ...Object.keys(describes.platformDependent)].sort((a: string, b: string) => a.localeCompare(b))
      const introspection = createIntrospectionTools(cli.blueprint, `${cli.root}-nothing-published`).map((tool) => tool.name)
      expect(labelled).toEqual(introspection.filter((name) => name !== 'stone_describes').sort())
    } finally {
      rmSync(http.root, { recursive: true, force: true })
      rmSync(cli.root, { recursive: true, force: true })
    }
  })

  it('the kernel of a console boot is the console\'s, which is why it is not trusted', async () => {
    const http = await bootTasksApp('node_http')
    const cli = await bootTasksApp('node_console')

    try {
      expect(consoleBoot(http, 'stone_kernel').eventHandler).toBe('RouterEventHandler')
      expect(consoleBoot(cli, 'stone_kernel').eventHandler).toBe('CommandRouterEventHandler')
      expect(consoleBoot(cli, 'stone_describes').platformDependent).toHaveProperty('stone_kernel')
    } finally {
      rmSync(http.root, { recursive: true, force: true })
      rmSync(cli.root, { recursive: true, force: true })
    }
  })

  it('notices an application that publishes after the server started', async () => {
    // `stone mcp` starts with the agent's session, usually before `stone dev`. The tools must read
    // the file when asked, not once at start, or "run the app once" would never be enough.
    const running = await bootTasksApp('node_http')
    rmSync(`${running.root}/.stone`, { recursive: true, force: true })

    try {
      const tools = createIntrospectionTools(running.blueprint, running.root)
      expect(call(tools, 'stone_describes').source).toBe('console-boot')

      publishAppContext(running.blueprint, running.root)

      expect(call(tools, 'stone_describes')).toMatchObject({ source: 'running-app', platform: 'node_http' })
    } finally {
      rmSync(running.root, { recursive: true, force: true })
    }
  })
})

describe('what the snapshot says about itself', () => {
  /** A blueprint answering the keys the snapshot reads, holding what real configuration can hold. */
  const blueprintWith = (stone: Record<string, unknown>): any => ({
    get: (key: string, fallback?: unknown) => (key === 'stone' ? stone : fallback)
  })

  it('says plainly what it cut: a deep value, a runaway list, a value that refers to itself', async () => {
    const running = await bootTasksApp('node_http')
    const loop: Record<string, unknown> = { name: 'loop' }
    loop.self = loop
    let deep: Record<string, unknown> = { leaf: true }
    for (let i = 0; i < 60; i++) { deep = { next: deep } }

    try {
      publishAppContext(blueprintWith({
        router: { definitions: running.blueprint.get('stone.router.definitions') },
        loop,
        deep,
        big: { items: Array.from({ length: 50_000 }, (_, i) => ({ id: i })) },
        text: { long: 'x'.repeat(10_000) }
      }), running.root)

      const published: any = readAppContext(running.root)
      const reasons = published.truncated.map((cut: { path: string, reason: string }) => `${cut.path}:${cut.reason}`)

      expect(reasons).toEqual(expect.arrayContaining([
        'stone.loop.self:circular',
        expect.stringMatching(/^stone\.deep\.next.*:depth$/),
        'stone.big.items:size',
        'stone.text.long:string'
      ]))
      // A cut is a marker that names itself, never a silent hole.
      expect(published.stone.loop.self).toBe('[circular: stone.loop]')
      expect(published.stone.big.items.at(-1)).toMatch(/^\[truncated: \d+ more items\]$/)
      expect(published.stone.text.long).toMatch(/\[truncated: 8000 more characters\]$/)
      // A runaway list somewhere else does not take the routes with it.
      expect(published.stone.router.definitions).toEqual(JSON.parse(JSON.stringify(published.stone.router.definitions)))
      expect(JSON.stringify(published.stone.router)).not.toContain('truncated')
      expect(call(createIntrospectionTools(blueprintWith({}), running.root), 'stone_routes')).toHaveLength(6)

      const describes = call(createIntrospectionTools(blueprintWith({}), running.root), 'stone_describes')
      expect(describes.truncated).toEqual(published.truncated)
      expect(describes.why).toContain('truncated')
    } finally {
      rmSync(running.root, { recursive: true, force: true })
    }
  })

  it('lists the first hundred cuts and counts the rest', () => {
    const root = mkdtempSync(join(tmpdir(), 'stone-mcp-cuts-'))

    try {
      publishAppContext(blueprintWith({ many: Object.fromEntries(Array.from({ length: 150 }, (_, i) => [`k${String(i)}`, 'x'.repeat(5_000)])) }), root)

      const published: any = readAppContext(root)

      expect(published.truncated).toHaveLength(101)
      expect(published.truncated.at(-1)).toEqual({ path: '(more)', reason: 'size', detail: '50 more cuts not listed' })
      expect(call(createIntrospectionTools(blueprintWith({}), root), 'stone_describes')).toMatchObject({ truncatedCount: 101 })
      expect(call(createIntrospectionTools(blueprintWith({}), root), 'stone_describes').truncated).toHaveLength(20)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('says nothing about cuts when nothing was cut', async () => {
    const running = await bootTasksApp('node_http')

    try {
      const describes = call(createIntrospectionTools(running.blueprint, running.root), 'stone_describes')

      expect(describes.source).toBe('running-app')
      expect(describes).not.toHaveProperty('truncated')
      expect(readAppContext(running.root)).not.toHaveProperty('truncated')
    } finally {
      rmSync(running.root, { recursive: true, force: true })
    }
  })

  it('reports the environment the process booted with next to the one Stone.js resolved', async () => {
    // Nothing sets `stone.env` under `stone dev` on 0.8.20 (open pull request #325 makes the CLI do it),
    // so it holds the framework default while NODE_ENV says development. Both are published, and neither
    // is mistaken for the other.
    vi.stubEnv('NODE_ENV', 'development')
    const running = await bootTasksApp('node_http')

    try {
      const app = call(createIntrospectionTools(running.blueprint, running.root), 'stone_app')

      expect(app.env).toBe(running.blueprint.get('stone.env'))
      expect(app.nodeEnv).toBe('development')
      expect(readAppContext(running.root)).toMatchObject({ env: running.blueprint.get('stone.env'), nodeEnv: 'development' })
    } finally {
      vi.unstubAllEnvs()
      rmSync(running.root, { recursive: true, force: true })
    }
  })

  it('does not report a NODE_ENV for a console boot, which has no process of its own to ask', async () => {
    const running = await bootTasksApp('node_http')

    try {
      expect(consoleBoot(running, 'stone_app')).not.toHaveProperty('nodeEnv')
    } finally {
      rmSync(running.root, { recursive: true, force: true })
    }
  })
})
