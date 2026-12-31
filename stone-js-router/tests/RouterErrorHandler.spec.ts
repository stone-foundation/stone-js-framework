import { RouterError } from '../src/errors/RouterError'
import { RouterErrorHandler } from '../src/RouterErrorHandler'
import { RouteMethodNotAllowedError } from '../src/errors/RouteMethodNotAllowedError'
import { RouteNotFoundError } from '../src/errors/RouteNotFoundError'

describe('RouterErrorHandler', () => {
  const createLogger = (): any => ({
    error: vi.fn(),
    info: vi.fn()
  })

  const createEvent = (type = 'html'): any => ({
    preferredType: vi.fn(() => type)
  })

  it('should throw if logger is not provided', () => {
    expect(() => new RouterErrorHandler({ logger: undefined as any })).toThrow(RouterError)
  })

  it('should handle RouteNotFoundError and return 404 (HTML)', () => {
    const logger = createLogger()
    const event = createEvent('html')
    const handler = new RouterErrorHandler({ logger })

    const error = new Error('Missing')
    error.name = 'RouteNotFoundError'

    const result = handler.handle(error, event)

    expect(result).toEqual({ statusCode: 404, content: 'Not Found' })
    // A route that is not there is what the client asked for: one info line, no stack, no error line.
    expect(logger.info).toHaveBeenCalledWith('Missing')
    expect(logger.error).not.toHaveBeenCalled()
  })

  it('should handle RouteMethodNotAllowedError and return 405 (JSON)', () => {
    const logger = createLogger()
    const event = createEvent('json')
    const handler = new RouterErrorHandler({ logger })

    const error = new Error('Wrong method')
    error.name = 'MethodNotAllowedError'

    const result = handler.handle(error, event)

    expect(result).toEqual({ statusCode: 405, content: { error: 'Method Not Allowed' } })
    expect(logger.info).toHaveBeenCalledWith('Wrong method')
    expect(logger.error).not.toHaveBeenCalled()
  })

  it('should emit an Allow header on 405 when the error carries allowed methods', () => {
    const logger = createLogger()
    const event = createEvent('html')
    const handler = new RouterErrorHandler({ logger })

    const error = new RouteMethodNotAllowedError('Wrong method', { metadata: { allowedMethods: ['GET', 'POST'] } })

    const result: any = handler.handle(error, event)

    expect(result.statusCode).toBe(405)
    expect(result.headers).toEqual({ Allow: 'GET, POST' })
  })

  it('should fallback to 500 for unknown error types', () => {
    const logger = createLogger()
    const event = createEvent('html')
    const handler = new RouterErrorHandler({ logger })

    const error = new Error('Something bad happened')

    const result = handler.handle(error, event)

    expect(result).toEqual({ statusCode: 500, content: 'Internal Server Error' })
    // What fails inside the router is the server's: the message and the error, with its stack.
    expect(logger.error).toHaveBeenCalledWith('Something bad happened', { error })
    expect(logger.info).not.toHaveBeenCalled()
  })

  it('should return JSON object if preferredType is json', async () => {
    const logger = createLogger()
    const event = createEvent('json')
    const handler = new RouterErrorHandler({ logger })

    const error = new Error('Unknown')
    error.name = 'Unknown'

    const result = await handler.handle(error, event)
    expect(result.content).toEqual({ error: 'Internal Server Error' })
  })

  it('should return string if preferredType is text/html/xml', async () => {
    const logger = createLogger()
    const handler = new RouterErrorHandler({ logger })

    const error = new Error('Boom')

    const htmlEvent = createEvent('html')
    const textEvent = createEvent('text')
    const xmlEvent = createEvent('xml')

    expect((await handler.handle(error, htmlEvent)).content).toBe('Internal Server Error')
    expect((await handler.handle(error, textEvent)).content).toBe('Internal Server Error')
    expect((await handler.handle(error, xmlEvent)).content).toBe('Internal Server Error')
  })

  describe('the status an error declares on itself', () => {
    // A handler registered for the same error name replaces this one, and has only the error to read.
    // A custom not-found page is one: it answered 500 for a route nobody declared, because this
    // handler's table was the only place that knew the answer was 404.
    it.each([
      ['RouteNotFoundError', new RouteNotFoundError('No such route'), 404],
      ['MethodNotAllowedError', new RouteMethodNotAllowedError('Wrong method'), 405]
    ])('%s carries the status the router answers for it', (_name, error, status) => {
      const handler = new RouterErrorHandler({ logger: createLogger() })

      expect((error as any).statusCode).toBe(status)
      expect((handler.handle(error, createEvent('html')) as any).statusCode).toBe((error as any).statusCode)
    })
  })
})
