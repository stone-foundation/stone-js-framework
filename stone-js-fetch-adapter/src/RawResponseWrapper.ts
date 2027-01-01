import { IRawResponseWrapper } from '@stone-js/core'
import { FetchRawResponseOptions } from './declarations'

/**
 * The statuses a Web `Response` cannot carry a body with (the Fetch standard's "null body status"
 * list, from which `1xx` is left out: a `Response` cannot have a status below 200 at all).
 */
const NULL_BODY_STATUSES = new Set([204, 205, 304])

/**
 * Builds a Web `Response` from the accumulated {@link FetchRawResponseOptions}.
 *
 * This is the raw response every WinterCG runtime understands, so the same wrapper works on
 * Cloudflare Workers, Deno, Bun and the Edge runtimes. Multiple `Set-Cookie` values are emitted
 * as repeated headers (the only correct way), not folded into one.
 */
export class RawResponseWrapper implements IRawResponseWrapper<Response> {
  /**
   * Factory.
   *
   * @param options - The accumulated response options.
   * @returns A new wrapper.
   */
  static create (options: Partial<FetchRawResponseOptions>): RawResponseWrapper {
    return new this(options)
  }

  /**
   * @param options - The accumulated response options.
   */
  private constructor (private readonly options: Partial<FetchRawResponseOptions>) {}

  /**
   * Produce the Web `Response`.
   *
   * @returns The response.
   */
  respond (): Response {
    const headers = new Headers(this.options.headers ?? {})

    for (const cookie of this.options.cookies ?? []) {
      headers.append('set-cookie', cookie)
    }

    const status = this.options.status ?? 500

    // `new Response('', { status: 204 })` throws: a status that carries no body takes `null`, not an
    // empty string, and a `204` or a `304` is exactly what a `DELETE`, a CORS preflight or an `ETag`
    // revalidation answers.
    return new Response(NULL_BODY_STATUSES.has(status) ? null : this.options.body ?? null, {
      status,
      statusText: this.options.statusText,
      headers
    })
  }
}
