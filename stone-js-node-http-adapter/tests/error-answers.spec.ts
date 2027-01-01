import { ILogger } from '@stone-js/core'
import { RunningApp, send, serveHandler } from './helpers/serveApp'
import { httpCoreBlueprint, InternalServerError, NotFoundError } from '@stone-js/http-core'

const INTERNAL = 'connect ECONNREFUSED db.internal:5432'

/** A client that wants text, and not the JSON an error is answered with when the client states no preference. */
const TEXT = { accept: 'text/plain' }

/** Everything a logger was given, as text: errors with their stack, their own properties and their cause. */
const dump = (value: unknown): string => {
  const seen = new WeakSet<object>()

  return JSON.stringify(value, (_key, item: unknown) => {
    if (typeof item !== 'object' || item === null) { return item }
    if (seen.has(item)) { return '[circular]' }
    seen.add(item)

    return item instanceof Error ? { ...item, name: item.name, message: item.message, stack: item.stack, cause: item.cause } : item
  })
}

describe('what a failure tells the client, and what it writes in the log, on a real server', () => {
  let app: RunningApp | undefined
  let lines: Array<{ level: string, message: string, context: string }>

  const logger = Object.fromEntries(['error', 'warn', 'info', 'debug', 'trace'].map((level) => [
    level,
    (message: string, context?: unknown) => { lines.push({ level, message, context: context === undefined ? '' : dump(context) }) }
  ])) as unknown as ILogger

  afterEach(async () => {
    await app?.stop()
    app = undefined
  })

  /** The answer to a request whose handler throws `failure`. */
  const failWith = async (failure: Error, headers: Record<string, string> = {}): Promise<{ status: number, body: string }> => {
    lines = []
    app = await serveHandler(() => { throw failure }, {
      blueprints: [httpCoreBlueprint as any],
      configure: (blueprint) => { blueprint.set('stone.logger.resolver', () => logger) }
    })

    const response = await send(`${app.url}/anything`, { headers })

    return { status: response.status, body: response.body.toString() }
  }

  describe('a server error', () => {
    it('answers the standard text of its status, not the message the error carries', async () => {
      // Measured before the fix: an error that declared `503` sent `connect ECONNREFUSED db.internal:5432`
      // as the body of the response.
      const { status, body } = await failWith(Object.assign(new Error(INTERNAL), { statusCode: 503 }), TEXT)

      expect(status).toBe(503)
      expect(body).toBe('Service Unavailable')
      expect(body).not.toContain('ECONNREFUSED')
    })

    it('answers the standard text in JSON too, for a client that asks for it', async () => {
      const { status, body } = await failWith(Object.assign(new Error(INTERNAL), { statusCode: 502 }), { accept: 'application/json' })

      expect(status).toBe(502)
      expect(JSON.parse(body)).toEqual({ error: 'Bad Gateway' })
    })

    it('does the same for a typed 500', async () => {
      const { status, body } = await failWith(new InternalServerError('ENOENT: no such file, open /srv/app/secrets.json'), TEXT)

      expect(status).toBe(500)
      expect(body).toBe('Internal Server Error')
    })

    it('keeps the message, and the stack, in the log at the error level', async () => {
      await failWith(Object.assign(new Error(INTERNAL), { statusCode: 503 }))

      const line = lines.find(({ message }) => message === INTERNAL)

      expect(line?.level).toBe('error')
      expect(line?.context).toContain('stack')
    })
  })

  describe('a client error', () => {
    it('keeps the message its author gave it, for a status the framework does not know by name', async () => {
      const { status, body } = await failWith(Object.assign(new Error('Quota exceeded for the free plan'), { statusCode: 429 }), TEXT)

      expect(status).toBe(429)
      expect(body).toBe('Quota exceeded for the free plan')
    })

    it('is one line at the info level, with no stack and no error object', async () => {
      // Measured before the fix: every 404 was an `error` line with a full stack, so a scanner
      // probing paths filled the error log.
      const { status } = await failWith(new NotFoundError('No such user 42'))

      expect(status).toBe(404)
      expect(lines.filter(({ level }) => level === 'error')).toEqual([])
      expect(lines.filter(({ level }) => level === 'info')).toEqual([{ level: 'info', message: 'No such user 42', context: '' }])
    })
  })

  describe('a request body that is not JSON', () => {
    const post = async (body: string): Promise<number> => {
      lines = []
      app = await serveHandler(() => 'never', {
        blueprints: [httpCoreBlueprint as any],
        configure: (blueprint) => { blueprint.set('stone.logger.resolver', () => logger) }
      })

      const url = new URL(`${app.url}/login`)
      const { request } = await import('node:http')

      return await new Promise((resolve, reject) => {
        const req = request(url, { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)) }, agent: false }, (response) => {
          response.resume()
          response.on('end', () => resolve(response.statusCode ?? 0))
        })
        req.on('error', reject)
        req.end(body)
      })
    }

    it.each([
      ['a value that is not JSON', '{"user":"ada","password": hunter2-secret-password}'],
      ['a truncated object', '{"user":"ada","password":"hunter2-secret-password"'],
      ['text after the object', '{"password":"hunter2-secret-password"} trailing hunter2-secret-password']
    ])('is a 400 whose log line is at the info level and carries no part of the body: %s', async (_label, body) => {
      // Measured before the fix: the line was an `error` with a stack, and its `cause` held the whole
      // body (`body: '{...}'`); the message of the parser quoted a few characters around the mistake.
      expect(await post(body)).toBe(400)

      expect(lines.filter(({ level }) => level === 'error')).toEqual([])
      expect(lines.length).toBeGreaterThan(0)
      expect(JSON.stringify(lines)).not.toContain('hunter2')
    })
  })
})
