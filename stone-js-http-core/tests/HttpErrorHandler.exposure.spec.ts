import { HttpError } from '../src/errors/HttpError'
import { HttpErrorHandler } from '../src/HttpErrorHandler'
import { NotFoundError } from '../src/errors/NotFoundError'
import { InternalServerError } from '../src/errors/InternalServerError'

/**
 * No mock of the responses: what the handler answers is what a client reads, and the lines it writes
 * are the ones a logger is given. A server error says the text of its status, a client error keeps
 * the message its author gave it, and the detail of either goes to the log at the level that fits.
 */
describe('what HttpErrorHandler tells the client and writes in the log', () => {
  const lines: Array<{ level: string, message: string, withError: boolean }> = []
  const logger: any = {
    info: (message: string, context?: unknown) => lines.push({ level: 'info', message, withError: context !== undefined }),
    error: (message: string, context?: unknown) => lines.push({ level: 'error', message, withError: context !== undefined })
  }
  const handler = new HttpErrorHandler({ logger })
  const wantsJson: any = { preferredType: () => 'json' }
  const wantsText: any = { preferredType: () => 'text' }

  beforeEach(() => { lines.length = 0 })

  class Declared extends Error {
    constructor (message: string, readonly statusCode: number) { super(message); this.name = 'Declared' }
  }

  it.each([
    [500, 'Internal Server Error'],
    [502, 'Bad Gateway'],
    [503, 'Service Unavailable'],
    [504, 'Gateway Timeout']
  ])('answers the text of %i, not the message of an error that declared it', (status, text) => {
    const error = new Declared('connect ECONNREFUSED db.internal:5432', status)

    expect(handler.handle(error, wantsText).content).toBe(text)
    expect(handler.handle(error, wantsJson).content).toEqual({ error: text })
    expect(handler.handle(error, wantsText).statusCode).toBe(status)
  })

  it('answers the text of an unknown 5xx status as a server error', () => {
    expect(handler.handle(new Declared('secret detail', 599), wantsText).content).toBe('Internal Server Error')
  })

  it('does not say what a typed server error carries', () => {
    expect(handler.handle(new InternalServerError('ENOENT: /srv/app/secrets.json'), wantsText).content).toBe('Internal Server Error')
    expect(handler.handle(new HttpError('db password is hunter2', 503), wantsText).content).toBe('Service Unavailable')
  })

  it('keeps the headers an error declared with its status, a 503 asking to retry for instance', () => {
    const error = Object.assign(new Declared('overloaded', 503), { headers: { 'Retry-After': '30' } })

    expect(handler.handle(error, wantsText).getHeader('Retry-After')).toBe('30')
  })

  it('keeps the message of a client error, whose author chose to tell the client', () => {
    expect(handler.handle(new Declared('Quota exceeded for the free plan', 429), wantsText).content).toBe('Quota exceeded for the free plan')
    expect(handler.handle(new Declared('Gone for good', 410), wantsJson).content).toEqual({ error: 'Gone for good' })
  })

  it('writes a server error as an error, with its message and the error itself', () => {
    const error = new Declared('connect ECONNREFUSED db.internal:5432', 503)

    handler.handle(error, wantsText)

    expect(lines).toEqual([{ level: 'error', message: 'connect ECONNREFUSED db.internal:5432', withError: true }])
  })

  it('writes an error that declares nothing as an error, because it is a fault of the server', () => {
    handler.handle(new Error('boom'), wantsText)

    expect(lines).toEqual([{ level: 'error', message: 'boom', withError: true }])
  })

  it.each([
    ['a typed 404', new NotFoundError('No such user 42')],
    ['a declared 429', new Declared('Quota exceeded', 429)],
    ['an HttpError of 409', new HttpError('Out of stock', 409)]
  ])('writes %s as one info line, with the message and no error object', (_label, error) => {
    handler.handle(error, wantsText)

    expect(lines).toEqual([{ level: 'info', message: error.message, withError: false }])
  })
})
