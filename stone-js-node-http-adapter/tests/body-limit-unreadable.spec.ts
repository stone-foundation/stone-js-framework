import { ILogger } from '@stone-js/core'
import { httpCoreBlueprint } from '@stone-js/http-core'
import { RunningApp, serveHandler } from './helpers/serveApp'

describe('a stone.http.body.limit that is not a size, on a real server', () => {
  let app: RunningApp | undefined
  let errors: string[]

  const logger = {
    error: (message: string) => { errors.push(message) },
    warn: () => {},
    info: () => {},
    debug: () => {},
    trace: () => {}
  } as unknown as ILogger

  afterEach(async () => {
    await app?.stop()
    app = undefined
  })

  /** Posts a JSON body of `size` bytes to an application whose configured limit is `limit`. */
  const post = async (limit: unknown, size: number): Promise<{ status: number, handled: boolean }> => {
    errors = []
    let handled = false
    app = await serveHandler(() => { handled = true; return { ok: true } }, {
      blueprints: [httpCoreBlueprint as any, { stone: { http: { body: { limit } } } } as any],
      configure: (blueprint) => { blueprint.set('stone.logger.resolver', () => logger) }
    })

    const response = await fetch(`${app.url}/anything`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ note: 'x'.repeat(size) })
    })

    return { status: response.status, handled }
  }

  it('is an error that names the key, and the handler does not run', async () => {
    // Measured before the fix: the value was read as "no value" and the body was bounded by 100000
    // bytes without a word, whatever the application had written.
    const { status, handled } = await post('a lot', 10)

    expect(status).toBe(500)
    expect(handled).toBe(false)
    expect(errors.join('\n')).toContain('stone.http.body.limit')
  })

  it('still reads a size written as text, in any case', async () => {
    expect((await post('2KB', 1000)).status).toBe(200)
    expect((await post('2KB', 3000)).status).toBe(413)
  })

  it('still reads a number of bytes', async () => {
    expect((await post(500, 100)).status).toBe(200)
    expect((await post(500, 600)).status).toBe(413)
  })
})
