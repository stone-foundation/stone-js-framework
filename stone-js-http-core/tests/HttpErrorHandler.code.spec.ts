import { HttpError } from '../src/errors/HttpError'
import { HttpErrorHandler } from '../src/HttpErrorHandler'
import { NotFoundError } from '../src/errors/NotFoundError'
import { BadRequestError } from '../src/errors/BadRequestError'
import { InternalServerError } from '../src/errors/InternalServerError'

/**
 * The body of an error, as a client reads it: `{ error }` always, and `code` when the error carries a
 * stable one. No mock of the responses, so what is asserted is what goes on the wire.
 */
describe('the body of an error answered as JSON', () => {
  const logger: any = { info: () => {}, error: () => {} }
  const handler = new HttpErrorHandler({ logger })
  const wantsJson: any = { preferredType: () => 'json' }
  const wantsHtml: any = { preferredType: () => 'html' }

  /** An error of a module: it declares its status, and a code that names it. */
  class Refused extends Error {
    constructor (message: string, readonly statusCode: number, readonly code?: string) { super(message); this.name = 'Refused' }
  }

  it('keeps `error` and adds the `code` of a client error that has one', () => {
    const response = handler.handle(new Refused('Too many requests, retry later.', 429, 'RATE_LIMIT_EXCEEDED'), wantsJson)

    expect(response.statusCode).toBe(429)
    expect(response.content).toEqual({ error: 'Too many requests, retry later.', code: 'RATE_LIMIT_EXCEEDED' })
  })

  it('adds nothing to the body of a client error that has no code: `{ error }`, as it always was', () => {
    expect(handler.handle(new Refused('Gone for good', 410), wantsJson).content).toEqual({ error: 'Gone for good' })
  })

  it('adds the code to the errors the handler answers by name', () => {
    expect(handler.handle(Object.assign(new BadRequestError('Bad input'), { code: 'BAD_INPUT' }), wantsJson).content)
      .toEqual({ error: 'Bad Request', code: 'BAD_INPUT' })
    expect(handler.handle(Object.assign(new NotFoundError('No such order'), { code: 'ORDER_NOT_FOUND' }), wantsJson).content)
      .toEqual({ error: 'Not Found', code: 'ORDER_NOT_FOUND' })
    expect(handler.handle(Object.assign(new HttpError('Teapot', 418), { code: 'TEAPOT' }), wantsJson).content)
      .toEqual({ error: 'I\'m a Teapot', code: 'TEAPOT' })
  })

  it('never puts the code of a server error on the wire: it may be the one of the system that failed', () => {
    const refused = handler.handle(new Refused('connect ECONNREFUSED db.internal:5432', 503, 'ECONNREFUSED'), wantsJson)
    const internal = handler.handle(Object.assign(new InternalServerError('ENOENT: /srv/secrets.json'), { code: 'ENOENT' }), wantsJson)
    const unknown = handler.handle(Object.assign(new Error('boom'), { code: 'ERR_BOOM' }), wantsJson)

    expect(refused.content).toEqual({ error: 'Service Unavailable' })
    expect(internal.content).toEqual({ error: 'Internal Server Error' })
    expect(unknown.content).toEqual({ error: 'Internal Server Error' })
  })

  it('ignores a code that is not a non-empty string', () => {
    expect(handler.handle(new Refused('Nope', 400, '' as any), wantsJson).content).toEqual({ error: 'Nope' })
    expect(handler.handle(Object.assign(new Refused('Nope', 400), { code: 42 }), wantsJson).content).toEqual({ error: 'Nope' })
  })

  it('says nothing of the code to a client that does not ask for JSON', () => {
    expect(handler.handle(new Refused('Too many requests, retry later.', 429, 'RATE_LIMIT_EXCEEDED'), wantsHtml).content)
      .toBe('Too many requests, retry later.')
  })
})
