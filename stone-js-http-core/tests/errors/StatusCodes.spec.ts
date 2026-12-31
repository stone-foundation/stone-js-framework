import { HttpError } from '../../src/errors/HttpError'
import { CookieError } from '../../src/errors/CookieError'
import { HttpErrorHandler } from '../../src/HttpErrorHandler'
import { NotFoundError } from '../../src/errors/NotFoundError'
import { ForbiddenError } from '../../src/errors/ForbiddenError'
import { BadRequestError } from '../../src/errors/BadRequestError'
import { UnauthorizedError } from '../../src/errors/UnauthorizedError'
import { InternalServerError } from '../../src/errors/InternalServerError'
import { MethodNotAllowedError } from '../../src/errors/MethodNotAllowedError'

/**
 * A handler registered for an error's name replaces this package's, and has only the error to read.
 * A server-rendered application's error page is one: it read no status off these classes and
 * answered `500` to a `NotFoundError`. The real handler is the reference, so the two cannot drift.
 */
describe('the status an HTTP error carries', () => {
  const handler = new HttpErrorHandler({ logger: { error: () => undefined, info: () => undefined } as any })
  const event: any = { preferredType: (_types: string[], fallback: string) => fallback }

  it.each([
    ['BadRequestError', new BadRequestError('message'), 400],
    ['UnauthorizedError', new UnauthorizedError('message'), 401],
    ['ForbiddenError', new ForbiddenError('message'), 403],
    ['NotFoundError', new NotFoundError('message'), 404],
    ['MethodNotAllowedError', new MethodNotAllowedError('message'), 405]
  ])('%s carries the status the default handler answers for it', (_name, error, status) => {
    expect((error as any).statusCode).toBe(status)
    expect(handler.handle(error, event).statusCode).toBe(status)
  })

  it('leaves the errors that are not a refusal on the default status', () => {
    // An internal failure is a 500 by default everywhere; declaring it would only make the default
    // handler print its message, which is often a system one, in the body.
    expect((new InternalServerError('message') as any).statusCode).toBeUndefined()
    expect((new CookieError('message') as any).statusCode).toBeUndefined()
  })

  it('does not touch the status an HttpError is built with', () => {
    expect(new HttpError('message', 418).statusCode).toBe(418)
    expect(new HttpError('message').statusCode).toBe(500)
  })

  it('answers the status of a subclass that stands for another one, whatever its name', () => {
    class GoneError extends NotFoundError {
      readonly statusCode: number = 410

      constructor (message: string) {
        super(message)
        this.name = 'GoneError'
      }
    }

    expect(handler.handle(new GoneError('message'), event).statusCode).toBe(410)
  })

  it('answers 404 for an error that extends NotFoundError under a name of its own', () => {
    class MissingUserError extends NotFoundError {
      constructor (message: string) {
        super(message)
        this.name = 'MissingUserError'
      }
    }

    expect(handler.handle(new MissingUserError('message'), event).statusCode).toBe(404)
  })
})
