import { SignJWT } from 'jose'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

/**
 * Shared by the specs.
 *
 * The secret below belongs to the tests alone. The app ships no secret: it reads `JWT_SECRET` and
 * refuses to boot without one, so every test run states the one it signs with.
 */
export const TEST_SECRET = 'test-only-secret-that-is-long-enough-to-sign-with-0123456789'

/** What the app expects of a token (see app/configurations/AuthConfiguration.ts). */
export const ISSUER = 'https://issuer.example'
export const AUDIENCE = 'tasks-api'

type Claims = Record<string, unknown>

interface TokenOptions {
  secret?: string
  alg?: string
  issuer?: string
  audience?: string
  expiresIn?: string | number
}

/**
 * Sign a token with `jose`, independently of the app's own `Authenticator`: the tests play the part
 * of an outside issuer, so they would catch the app agreeing with itself and nobody else.
 */
export async function token (claims: Claims = {}, options: TokenOptions = {}): Promise<string> {
  return await new SignJWT({ scope: 'tasks:read tasks:write', ...claims })
    .setProtectedHeader({ alg: options.alg ?? 'HS256' })
    .setSubject('ana')
    .setIssuer(options.issuer ?? ISSUER)
    .setAudience(options.audience ?? AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(options.expiresIn ?? '1h')
    .sign(new TextEncoder().encode(options.secret ?? TEST_SECRET))
}

/** Boot the real application in memory, with the tests' own secret. */
export async function bootApp (): Promise<Awaited<ReturnType<typeof createTestApp>>> {
  process.env.JWT_SECRET = TEST_SECRET
  return await createTestApp()
}

/** A request, optionally carrying a Bearer token and a JSON body. */
export function request (method: string, url: string, options: { bearer?: string, body?: Record<string, unknown> } = {}): ReturnType<typeof makeIncomingHttpEvent> {
  const headers: Record<string, string> = { accept: 'application/json' }

  if (options.bearer !== undefined) { headers.authorization = `Bearer ${options.bearer}` }
  if (options.body !== undefined) { headers['content-type'] = 'application/json' }

  return makeIncomingHttpEvent({ method, url, headers, body: options.body })
}
