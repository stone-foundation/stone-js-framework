import { HttpError } from '../src/errors/HttpError'
import { HttpErrorHandler } from '../src/HttpErrorHandler'
import { ILogger, IntegrationError } from '@stone-js/core'
import { NotFoundError } from '../src/errors/NotFoundError'
import { ForbiddenError } from '../src/errors/ForbiddenError'
import { BadRequestError } from '../src/errors/BadRequestError'
import { UnauthorizedError } from '../src/errors/UnauthorizedError'
import { MethodNotAllowedError } from '../src/errors/MethodNotAllowedError'

vi.mock('../src/HttpResponse', () => ({
  notFoundHttpResponse: vi.fn().mockReturnValue({ status: 404, statusCode: 404, body: 'Not Found' }),
  forbiddenHttpResponse: vi.fn().mockReturnValue({ status: 403, statusCode: 403, body: 'Forbidden' }),
  badRequestHttpResponse: vi.fn().mockReturnValue({ status: 400, statusCode: 400, body: 'Bad Request' }),
  unauthorizedHttpResponse: vi.fn().mockReturnValue({ status: 401, statusCode: 401, body: 'Unauthorized' }),
  serverErrorHttpResponse: vi.fn().mockReturnValue({ status: 500, statusCode: 500, body: 'Internal Server Error' }),
  createHttpResponse: vi.fn((body, statusCode, headers) => ({ body, status: statusCode, statusCode, headers })),
  methodNotAllowedHttpResponse: vi.fn().mockReturnValue({ status: 405, statusCode: 405, body: 'Method Not Allowed' })
}))

describe('HttpErrorHandler', () => {
  const event: any = {
    tempType: 'html',
    preferredType: (_types: string[], defaultType: string) => {
      return event.tempType ?? defaultType
    }
  }
  let mockLogger: ILogger
  let handler: HttpErrorHandler

  beforeEach(() => {
    mockLogger = {
      error: vi.fn(),
      info: vi.fn()
    } as unknown as ILogger

    handler = new HttpErrorHandler({ logger: mockLogger })
  })

  test('should let an error through, unanswered and unlogged, when the event is not an HTTP one', () => {
    const error = new NotFoundError('Resource not found')

    expect(() => handler.handle(error, { source: { platform: 'node_console' } } as any)).toThrow(error)
    expect(() => handler.handle(error, undefined as any)).toThrow(error)
    expect(mockLogger.error).not.toHaveBeenCalled()
  })

  test('should throw an IntegrationError if logger is not provided', () => {
    expect(() => new HttpErrorHandler({ logger: undefined as any })).toThrowError(IntegrationError)
  })

  test('should log a client error at the info level and return OutgoingHttpResponse for NotFoundError', () => {
    const error = new NotFoundError('Resource not found')

    const response = handler.handle(error, event)

    expect(mockLogger.info).toHaveBeenCalledWith('Resource not found')
    expect(mockLogger.error).not.toHaveBeenCalled()
    expect(response).toMatchObject({ status: 404, body: 'Not Found' })
  })

  test('should log an error and return OutgoingHttpResponse for ForbiddenError', () => {
    const error = new ForbiddenError('Access forbidden')

    const response = handler.handle(error, event)

    expect(mockLogger.info).toHaveBeenCalledWith('Access forbidden')
    expect(mockLogger.error).not.toHaveBeenCalled()
    expect(response).toMatchObject({ status: 403, body: 'Forbidden' })
  })

  test('should log an error and return OutgoingHttpResponse for UnauthorizedError', () => {
    const error = new UnauthorizedError('Unauthorized access')

    const response = handler.handle(error, event)

    expect(mockLogger.info).toHaveBeenCalledWith('Unauthorized access')
    expect(mockLogger.error).not.toHaveBeenCalled()
    expect(response).toMatchObject({ status: 401, body: 'Unauthorized' })
  })

  test('should log an error and return OutgoingHttpResponse for MethodNotAllowedError', () => {
    const error = new MethodNotAllowedError('Method not allowed')

    const response = handler.handle(error, event)

    expect(mockLogger.info).toHaveBeenCalledWith('Method not allowed')
    expect(mockLogger.error).not.toHaveBeenCalled()
    expect(response).toMatchObject({ status: 405, body: 'Method Not Allowed' })
  })

  test('should log an error and return OutgoingHttpResponse for BadRequestError', () => {
    const error = new BadRequestError('Bad Request')

    const response = handler.handle(error, event)

    expect(mockLogger.info).toHaveBeenCalledWith('Bad Request')
    expect(mockLogger.error).not.toHaveBeenCalled()
    expect(response).toMatchObject({ status: 400, body: 'Bad Request' })
  })

  test('should log an error and return an OutgoingHttpResponse', () => {
    event.tempType = 'json'
    const error = new HttpError('Custom error', 503, { 'Content-Type': 'application/json' })

    const response = handler.handle(error, event)

    expect(mockLogger.error).toHaveBeenCalledWith('Custom error', { error })
    expect(response).toMatchObject({
      body: { error: 'Service Unavailable' },
      status: 503,
      headers: { 'Content-Type': 'application/json' }
    })
  })

  test('should log an error and return an OutgoingHttpResponse with bad values', () => {
    const error = new HttpError('Custom error', 700)

    const response = handler.handle(error, event)

    expect(mockLogger.error).toHaveBeenCalledWith('Custom error', { error })
    expect(response).toMatchObject({
      body: { error: 'Unknown Status' },
      status: 700,
      headers: new Headers()
    })
  })

  test('should log an error and return OutgoingHttpResponse for unknown error types', () => {
    const error = new Error('Unknown error')

    const response = handler.handle(error, event)

    expect(mockLogger.error).toHaveBeenCalledWith('Unknown error', { error })
    expect(response).toMatchObject({ status: 500, body: 'Internal Server Error' })
  })
})

describe('an error that declares its own status', () => {
  const handle = (error: Error): any => {
    const handler: any = new HttpErrorHandler({ logger: { error: vi.fn(), info: vi.fn() } } as any)
    return handler.handle(error, { preferredType: () => 'json' } as any)
  }

  class AgnosticRefusal extends Error {
    readonly statusCode = 429
    readonly headers = { 'Retry-After': '30' }
    constructor () { super('Too many requests'); this.name = 'AgnosticRefusal' }
  }

  it('answers that status, instead of turning a refusal into a bug report', () => {
    // A platform-agnostic module cannot import this package, so it says what it means on the error.
    // Keyed only by name, every one of those answered 500: a deliberate refusal read as a crash, and
    // a caller told to retry something that was never going to succeed.
    const response: any = handle(new AgnosticRefusal())

    expect(response.status).toBe(429)
    expect(response.headers).toEqual({ 'Retry-After': '30' })
  })

  it('keeps 500 for an error that declares nothing usable', () => {
    class Plain extends Error {}
    class Nonsense extends Error { readonly statusCode = 42 }

    expect(handle(new Plain('boom')).status).toBe(500)
    expect(handle(new Nonsense('boom')).status).toBe(500)
  })

  it('still matches a known name first', () => {
    class KnownName extends Error {
      readonly statusCode = 418
      constructor () { super('nope'); this.name = 'NotFoundError' }
    }

    expect(handle(new KnownName()).status).toBe(404)
  })
})
