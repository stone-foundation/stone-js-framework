import { HttpError } from '../src/errors/HttpError'
import { BadRequestError } from '../src/errors/BadRequestError'
import { errorStatusCode } from '../src/utils'

describe('errorStatusCode', () => {
  describe('where the status is read, in this order', () => {
    it('is the status the error declares itself', () => {
      expect(errorStatusCode(Object.assign(new Error('x'), { statusCode: 404 }))).toBe(404)
    })

    it('is the status the cause declares as `statusCode` when the error declares none', () => {
      expect(errorStatusCode(new Error('x', { cause: { statusCode: 422 } }))).toBe(422)
    })

    it('is the status the cause declares as `status`, which is what a body that cannot be read carries', () => {
      expect(errorStatusCode(new Error('x', { cause: { status: 413 } }))).toBe(413)
    })

    it('prefers the error to its cause, and `statusCode` to `status` on the cause', () => {
      const cause = { statusCode: 422, status: 413 }

      expect(errorStatusCode(Object.assign(new Error('x', { cause }), { statusCode: 404 }))).toBe(404)
      expect(errorStatusCode(new Error('x', { cause }))).toBe(422)
    })

    it('reads the typed errors of this package', () => {
      expect(errorStatusCode(new BadRequestError('Invalid Host'))).toBe(400)
      expect(errorStatusCode(new HttpError('Teapot', 418))).toBe(418)
      expect(errorStatusCode(new Error('Failed to parse the body', { cause: new BadRequestError('bad') }))).toBe(400)
    })
  })

  describe('a class that declares none but goes by a name the default error handler answers', () => {
    // The `ForbiddenError` of CASL, re-exported by `@stone-js/authz`, is the real case: it is a 403 to
    // the Node error handler, which reads the name, and was a 500 to the adapters that read the status.
    const named = (name: string): Error => Object.assign(new Error('x'), { name })

    it.each([
      ['BadRequestError', 400],
      ['UnauthorizedError', 401],
      ['ForbiddenError', 403],
      ['NotFoundError', 404],
      ['MethodNotAllowedError', 405]
    ])('reads %s as %i', (name, status) => {
      expect(errorStatusCode(named(name))).toBe(status)
    })

    it('prefers a status the error declares to its name', () => {
      expect(errorStatusCode(Object.assign(named('ForbiddenError'), { statusCode: 451 }))).toBe(451)
    })

    it('does not read the name of anything else, nor a name from the prototype chain', () => {
      expect(errorStatusCode(named('ValidationError'))).toBe(500)
      expect(errorStatusCode(named('constructor'))).toBe(500)
      expect(errorStatusCode(named('__proto__'))).toBe(500)
      expect(errorStatusCode({ name: 403 })).toBe(500)
    })
  })

  describe('when no one declares a status', () => {
    it('is an internal error', () => {
      expect(errorStatusCode(new Error('boom'))).toBe(500)
      expect(errorStatusCode(new Error('boom', { cause: {} }))).toBe(500)
      expect(errorStatusCode(new Error('boom', { cause: new Error('inner') }))).toBe(500)
    })

    it('is the fallback the caller gives', () => {
      expect(errorStatusCode(new Error('boom'), 503)).toBe(503)
    })

    it('is the fallback for something that is not an error at all', () => {
      expect(errorStatusCode(undefined)).toBe(500)
      expect(errorStatusCode(null)).toBe(500)
      expect(errorStatusCode('boom')).toBe(500)
      expect(errorStatusCode(404)).toBe(500)
      expect(errorStatusCode({}, 502)).toBe(502)
    })

    it('is the fallback when the cause is not an object', () => {
      expect(errorStatusCode({ cause: null })).toBe(500)
      expect(errorStatusCode({ cause: 'closed' })).toBe(500)
      expect(errorStatusCode({ cause: 404 })).toBe(500)
    })
  })

  describe('which statuses are believed', () => {
    it('is an integer from 400 to 599, both ends included', () => {
      expect(errorStatusCode({ statusCode: 400 }, 500)).toBe(400)
      expect(errorStatusCode({ statusCode: 599 }, 500)).toBe(599)
    })

    it('is not a success, a redirect or a code no server sends', () => {
      // `res.statusCode = 200` on a failure answers success, and a number outside 100 to 999 makes the
      // platform throw from inside the handler that exists to not throw.
      for (const claimed of [0, -404, 99, 200, 204, 302, 399, 600, 1000, 99999]) {
        expect(errorStatusCode({ statusCode: claimed }), `statusCode ${claimed}`).toBe(500)
        expect(errorStatusCode({ cause: { status: claimed } }), `cause.status ${claimed}`).toBe(500)
      }
    })

    it('is not a number that is not an integer, nor something that is not a number', () => {
      for (const claimed of [404.5, NaN, Infinity, -Infinity, '404', '', null, true, [404], { code: 404 }]) {
        expect(errorStatusCode({ statusCode: claimed }, 503), `statusCode ${String(claimed)}`).toBe(503)
        expect(errorStatusCode({ cause: { statusCode: claimed } }, 503), `cause.statusCode ${String(claimed)}`).toBe(503)
        expect(errorStatusCode({ cause: { status: claimed } }, 503), `cause.status ${String(claimed)}`).toBe(503)
      }
    })

    it('goes on to the next place when one claims something it does not believe', () => {
      expect(errorStatusCode(Object.assign(new Error('x', { cause: { status: 413 } }), { statusCode: 200 }))).toBe(413)
      expect(errorStatusCode(new Error('x', { cause: { statusCode: '422', status: 413 } }))).toBe(413)
      expect(errorStatusCode(Object.assign(new Error('x', { cause: { statusCode: 302, status: 0 } }), { statusCode: 404.5 }))).toBe(500)
    })
  })
})
