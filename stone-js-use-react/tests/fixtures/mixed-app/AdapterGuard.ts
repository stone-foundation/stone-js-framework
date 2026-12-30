import { AdapterMiddleware } from '@stone-js/core'

/** What a failing adapter middleware needs to read: the raw platform event, and the way on. */
interface GuardContext { rawEvent?: { headers?: Record<string, string | undefined> } }
type Next = (context: GuardContext) => Promise<unknown>

/**
 * An application's own adapter middleware: the kind that checks something about the platform event
 * before the kernel is reached (a tenant gate, a signature, a protocol rule).
 *
 * It fails on demand, in the ways an adapter-level error shows up in practice, so that a test can
 * raise errors where the kernel is not involved. `createTestApp()` drops adapter middleware (it hands
 * over a ready event), so only a real server runs it.
 */
@AdapterMiddleware()
export class AdapterGuard {
  async handle (context: GuardContext, next: Next): Promise<unknown> {
    switch (context.rawEvent?.headers?.['x-adapter-fail']) {
      case 'plain':
        throw new Error('connect ECONNREFUSED db-primary.internal:5432')
      case 'forbidden':
        // The way the Node adapter's own handler reads a status: from the cause.
        throw Object.assign(new Error('Tenant acme is suspended.'), { cause: { status: 403 } })
      case 'conflict':
        // The way an http-core error and a library error declare one: on the error.
        throw Object.assign(new Error('That tenant already exists.'), { statusCode: 409 })
      case 'unavailable':
        throw Object.assign(new Error('connect ECONNREFUSED db-replica.internal:5432'), { statusCode: 503 })
      case 'not-a-status':
        throw Object.assign(new Error('a number that is not an error status'), { statusCode: 200 })
      default:
        return await next(context)
    }
  }
}
