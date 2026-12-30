import { createServer } from 'node:net'
import { execFileSync, spawn, ChildProcess } from 'node:child_process'

/** A port nobody is listening on, found by asking the system for one. */
const freePort = async (): Promise<number> => await new Promise((resolve, reject) => {
  const probe = createServer()
  probe.once('error', reject)
  probe.listen(0, () => {
    const { port } = probe.address() as { port: number }
    probe.close(() => resolve(port))
  })
})

describe('the built application', () => {
  let server: ChildProcess | undefined

  afterAll(async () => {
    if (server === undefined) return
    const closed = new Promise((resolve) => server?.once('close', resolve))
    server.kill('SIGTERM')
    await closed
  })

  it('serves GET /hello over Node HTTP', async () => {
    execFileSync('npx', ['stone', 'build'], { cwd: process.cwd(), stdio: 'pipe' })
    const port = await freePort()
    server = spawn('node', ['dist/server.mjs'], { cwd: process.cwd(), env: { ...process.env, PORT: String(port) }, stdio: 'pipe' })

    let response: Response | undefined
    for (let attempt = 0; attempt < 50 && response === undefined; attempt++) {
      try {
        response = await fetch(`http://localhost:${port}/hello`)
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 200))
      }
    }

    expect(response?.status).toBe(200)
    expect(await response?.json()).toEqual({ message: 'Hello from Stone.js' })
  }, 120_000)
})
