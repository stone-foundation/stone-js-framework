import { Config } from '@stone-js/config'
import { IBlueprint, ILogger } from '@stone-js/core'
import { HttpError } from '../../src/errors/HttpError'
import { IncomingHttpEvent } from '../../src/IncomingHttpEvent'
import { httpCoreBlueprint } from '../../src/options/HttpConfig'
import { CookieCollection } from '../../src/cookies/CookieCollection'
import { RequestLimitsMiddleware } from '../../src/middleware/RequestLimitsMiddleware'

const DOCS = 'https://stonejs.dev/docs/adapters/node-http#request-limits'

/** A blueprint that answers with the limits it is given, and the fallback for any other key. */
const makeBlueprint = (limits: Record<string, number>): IBlueprint => ({
  get: vi.fn((key: string, fallback: number) => limits[key] ?? fallback)
} as unknown as IBlueprint)

/** The blueprint of an application that changed nothing: what `httpCoreBlueprint` ships, read through the real store. */
const makeDefaultBlueprint = (): IBlueprint => {
  const blueprint = Config.create()
  blueprint.set(httpCoreBlueprint)
  return blueprint as unknown as IBlueprint
}

/** A logger that keeps every line it is given, whatever its level, with the level. */
const makeLogger = (): { logger: ILogger, lines: Array<{ level: string, message: string }> } => {
  const lines: Array<{ level: string, message: string }> = []
  const at = (level: string) => (message: string): void => { lines.push({ level, message }) }
  const logger = { info: at('info'), warn: at('warn'), error: at('error'), debug: at('debug'), trace: at('trace') } as unknown as ILogger

  return { logger, lines }
}

const makeEvent = (headers: Record<string, string>, cookie?: string): IncomingHttpEvent =>
  IncomingHttpEvent.create({
    url: new URL('http://localhost/'),
    headers,
    cookies: CookieCollection.create(cookie)
  } as any)

/** `count` distinct headers. */
const headersOf = (count: number): Record<string, string> =>
  Object.fromEntries(Array.from({ length: count }, (_, index) => [`x-header-${index}`, 'v']))

/** A cookie header with `count` distinct cookies. */
const cookiesOf = (count: number): string =>
  Array.from({ length: count }, (_, index) => `c${index}=v`).join('; ')

const next = async (): Promise<any> => 'ok'

describe('RequestLimitsMiddleware', () => {
  it('passes through when within limits, and writes nothing', async () => {
    const { logger, lines } = makeLogger()
    const mw = new RequestLimitsMiddleware({ blueprint: makeBlueprint({ 'stone.http.limits.maxHeaders': 10, 'stone.http.limits.maxCookies': 10 }), logger })

    const result = await mw.handle(makeEvent({ a: '1', b: '2' }), next as any)

    expect(result).toBe('ok')
    expect(lines).toEqual([])
  })

  it('rejects too many headers with 431', async () => {
    const { logger } = makeLogger()
    const mw = new RequestLimitsMiddleware({ blueprint: makeBlueprint({ 'stone.http.limits.maxHeaders': 1 }), logger })

    await expect(mw.handle(makeEvent({ a: '1', b: '2', c: '3' }), next as any)).rejects.toMatchObject({ statusCode: 431 })
  })

  it('rejects too many cookies with 431', async () => {
    const { logger } = makeLogger()
    const mw = new RequestLimitsMiddleware({ blueprint: makeBlueprint({ 'stone.http.limits.maxCookies': 1 }), logger })

    await expect(mw.handle(makeEvent({}, 'a=1; b=2; c=3'), next as any)).rejects.toBeInstanceOf(HttpError)
  })

  it('disables checks when limits are 0, and writes nothing', async () => {
    const { logger, lines } = makeLogger()
    const mw = new RequestLimitsMiddleware({ blueprint: makeBlueprint({ 'stone.http.limits.maxHeaders': 0, 'stone.http.limits.maxCookies': 0 }), logger })

    const result = await mw.handle(makeEvent({ a: '1', b: '2', c: '3' }, 'a=1; b=2; c=3'), next as any)

    expect(result).toBe('ok')
    expect(lines).toEqual([])
  })

  it('lets an event that is not an HTTP one through: a console command has no headers to count', async () => {
    const { logger, lines } = makeLogger()
    const mw = new RequestLimitsMiddleware({ blueprint: makeBlueprint({ 'stone.http.limits.maxHeaders': 1, 'stone.http.limits.maxCookies': 1 }), logger })

    const result = await mw.handle({ name: 'ConsoleCommand' } as unknown as IncomingHttpEvent, next as any)

    expect(result).toBe('ok')
    expect(lines).toEqual([])
  })
})

describe('what the application is told when a default limit refuses a request', () => {
  it('names the header limit, its key, how to raise it and the documentation, on one info line', async () => {
    const { logger, lines } = makeLogger()
    const mw = new RequestLimitsMiddleware({ blueprint: makeDefaultBlueprint(), logger })

    const refusal = await mw.handle(makeEvent(headersOf(101)), next as any).catch((error: unknown) => error)

    expect(refusal).toMatchObject({ statusCode: 431, message: 'Too many request headers (101 > 100).' })
    expect(lines).toEqual([{
      level: 'info',
      message:
        'Request refused with 431: it carries 101 headers (limit stone.http.limits.maxHeaders: 100). ' +
        "Raise the limit with blueprint.set('stone.http.limits.maxHeaders', 200) in a configuration step, or set it to 0 to turn the check off. " +
        `Documentation: ${DOCS}`
    }])
  })

  it('names the cookie limit, its key, how to raise it and the documentation, on one info line', async () => {
    const { logger, lines } = makeLogger()
    const mw = new RequestLimitsMiddleware({ blueprint: makeDefaultBlueprint(), logger })

    const refusal = await mw.handle(makeEvent({}, cookiesOf(51)), next as any).catch((error: unknown) => error)

    expect(refusal).toMatchObject({ statusCode: 431, message: 'Too many cookies (51 > 50).' })
    expect(lines).toEqual([{
      level: 'info',
      message:
        'Request refused with 431: it carries 51 cookies (limit stone.http.limits.maxCookies: 50). ' +
        "Raise the limit with blueprint.set('stone.http.limits.maxCookies', 100) in a configuration step, or set it to 0 to turn the check off. " +
        `Documentation: ${DOCS}`
    }])
  })

  it.each([
    ['100 headers', makeEvent(headersOf(100))],
    ['50 cookies', makeEvent({}, cookiesOf(50))]
  ])('accepts a request at the default limit (%s) and writes nothing', async (_label, event) => {
    const { logger, lines } = makeLogger()
    const mw = new RequestLimitsMiddleware({ blueprint: makeDefaultBlueprint(), logger })

    expect(await mw.handle(event, next as any)).toBe('ok')
    expect(lines).toEqual([])
  })

  it.each([
    ['headers', 'stone.http.limits.maxHeaders', 150, (count: number) => makeEvent(headersOf(count))],
    ['cookies', 'stone.http.limits.maxCookies', 80, (count: number) => makeEvent({}, cookiesOf(count))]
  ])('a limit the application raised is the threshold: %s', async (_what, key, raised, makeRequest) => {
    const { logger, lines } = makeLogger()
    const blueprint = makeDefaultBlueprint()
    blueprint.set(key, raised)
    const mw = new RequestLimitsMiddleware({ blueprint, logger })

    expect(await mw.handle(makeRequest(raised), next as any)).toBe('ok')
    expect(lines).toEqual([])

    await expect(mw.handle(makeRequest(raised + 1), next as any)).rejects.toMatchObject({ statusCode: 431 })
    expect(lines).toHaveLength(1)
    expect(lines[0].message).toContain(`(limit ${key}: ${raised})`)
    expect(lines[0].message).toContain(`blueprint.set('${key}', ${raised * 2})`)
  })

  it.each([
    ['headers', 'stone.http.limits.maxHeaders', makeEvent(headersOf(500))],
    ['cookies', 'stone.http.limits.maxCookies', makeEvent({}, cookiesOf(500))]
  ])('0 turns the %s check off, as the line says it does', async (_what, key, event) => {
    const { logger, lines } = makeLogger()
    const blueprint = makeDefaultBlueprint()
    blueprint.set(key, 0)
    const mw = new RequestLimitsMiddleware({ blueprint, logger })

    expect(await mw.handle(event, next as any)).toBe('ok')
    expect(lines).toEqual([])
  })

  it('writes counts and key names only: no header, no cookie, no value of the request', async () => {
    const { logger, lines } = makeLogger()
    const mw = new RequestLimitsMiddleware({ blueprint: makeBlueprint({ 'stone.http.limits.maxHeaders': 1, 'stone.http.limits.maxCookies': 1 }), logger })
    const secret = { authorization: 'Bearer top-secret-token', 'x-api-key': 'hunter2' }

    await mw.handle(makeEvent(secret), next as any).catch(() => {})
    await mw.handle(makeEvent({}, 'session=abc123; theme=dark'), next as any).catch(() => {})

    const written = lines.map(({ message }) => message).join('\n')
    expect(lines).toHaveLength(2)
    for (const leaked of ['top-secret-token', 'hunter2', 'authorization', 'x-api-key', 'abc123', 'session', 'theme']) {
      expect(written).not.toContain(leaked)
    }
  })

  it('refuses a request that is over both limits with the header refusal, the first check, and writes one line', async () => {
    const { logger, lines } = makeLogger()
    const mw = new RequestLimitsMiddleware({ blueprint: makeDefaultBlueprint(), logger })

    await expect(mw.handle(makeEvent(headersOf(101), cookiesOf(51)), next as any)).rejects.toMatchObject({ message: 'Too many request headers (101 > 100).' })
    expect(lines).toHaveLength(1)
  })
})
