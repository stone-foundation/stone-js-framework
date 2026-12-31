import { parse } from 'cookie'
import { Cookie } from './Cookie'
import { CookieOptions } from '../declarations'
import { CookieError } from '../errors/CookieError'
import { isCookieValueSerialized, isCookieValueSigned, isSignableCookieSecret, unsignCookieValue } from './utils'

/**
 * The options that were actually given: an option set to `undefined` is the same as no option.
 *
 * @param options - Cookie options.
 * @returns The options without the undefined ones.
 */
const given = (options: CookieOptions): CookieOptions => {
  return Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined))
}

/**
 * Class representing a collection of Cookies.
 */
export class CookieCollection {
  private secret?: string
  private options: CookieOptions
  private readonly cookies: Map<string, Cookie>

  /**
   * Create a CookieCollection.
   *
   * @param cookie - String cookie from header.
   * @param options - Cookies options.
   * @param secret - Secret value to sign and unsign cookies.
   */
  static create (cookie?: string, options: CookieOptions = {}, secret?: string): CookieCollection {
    return new this(cookie, options, secret)
  }

  /**
   * Create a CookieCollection.
   *
   * @param cookie - String cookie from header.
   * @param options - Cookies options.
   * @param secret - Secret value to sign and unsign cookies.
   */
  protected constructor (cookie?: string, options: CookieOptions = {}, secret?: string) {
    this.secret = secret
    this.options = options
    this.cookies = this.parse(cookie)
  }

  /**
   * Add a cookie to the collection.
   *
   * @param name - Cookie name.
   * @param value - Cookie value.
   * @param options - Cookie options.
   */
  add (name: string, value: unknown, options: CookieOptions = {}): this {
    this.cookies.set(name, Cookie.create(name, value, { ...this.options, ...options }))
    return this
  }

  /**
   * Update a cookie in the collection.
   *
   * @param name - Cookie name.
   * @param value - New cookie value.
   * @param options - Cookie options.
   */
  update (name: string, value: unknown, options: CookieOptions = {}): this {
    const cookie = this.cookies.get(name)
    if (cookie !== undefined) {
      this.cookies.set(name, cookie.cloneWith(value, options))
    }
    return this
  }

  /**
   * Get a cookie from the collection.
   *
   * @param name - Cookie name.
   * @returns Cookie value.
   */
  get (name: string): Cookie | undefined

  /**
   * Get a cookie from the collection.
   *
   * @param name - Cookie name.
   * @param fallback - Fallback value if the cookie does not exist.
   * @returns Cookie value.
   */
  get (name: string, fallback: Cookie): Cookie

  /**
   * Get a cookie from the collection.
   *
   * @param name - Cookie name.
   * @param fallback - Fallback value if the cookie does not exist.
   * @returns Cookie value.
   */
  get (name: string, fallback?: Cookie): Cookie | undefined {
    return this.cookies.get(name) ?? fallback
  }

  /**
   * Get a cookie value from the collection.
   *
   * @param name - Cookie name.
   * @returns Cookie value.
   */
  getValue<ValueType = unknown>(name: string): ValueType | undefined

  /**
   * Get a cookie value from the collection.
   *
   * @param name - Cookie name.
   * @param fallback - Fallback value if the cookie does not exist.
   * @returns Cookie value.
   */
  getValue<ValueType = unknown>(name: string, fallback: ValueType): ValueType

  /**
   * Get a cookie value from the collection.
   *
   * @param name - Cookie name.
   * @param fallback - Fallback value if the cookie does not exist.
   * @returns Cookie value.
   */
  getValue<ValueType = unknown>(name: string, fallback?: ValueType): ValueType | undefined {
    return this.cookies.get(name)?.getValue() ?? fallback
  }

  /**
   * Check if the collection has a cookie.
   *
   * @param name - Cookie name.
   */
  has (name: string): boolean {
    return this.cookies.has(name)
  }

  /**
   * Remove a cookie from the collection.
   *
   * @param name - Cookie name to remove.
   * @param options - Cookie options.
   * @param force - If true, remove only from collection without setting expiry.
   */
  remove (name: string, options: CookieOptions = {}, force: boolean = false): this {
    if (force) {
      this.cookies.delete(name)
    } else {
      this.update(name, '', { ...options, maxAge: -1 })
    }
    return this
  }

  /**
   * Get all cookies in the collection.
   *
   * @param serialize - If true, serialize the cookies.
   */
  all<S extends boolean>(serialize: S = false as S): S extends true ? string[] : Record<string, unknown> {
    const values = Array.from(this.cookies.values())
    return (serialize
      ? values.map((v) => v.serialize(this.secret))
      : Object.fromEntries(values.map((v) => [v.name, v.value]))) as S extends true ? string[] : Record<string, unknown>
  }

  /**
   * Check if the collection is empty.
   */
  isEmpty (): boolean {
    return this.cookies.size === 0
  }

  /**
   * Clear all cookies from the collection.
   *
   * @param force - If true, remove only from collection without setting expiry.
   */
  clear (force: boolean = false): this {
    if (force) {
      this.cookies.clear()
    } else {
      this.cookies.forEach((v) => this.update(v.name, '', { expires: new Date(1) }))
    }
    return this
  }

  /**
   * Set secure flag for all cookies in the collection.
   *
   * @param value - Whether the cookies are secure.
   */
  secure (value: boolean = false): this {
    this.cookies.forEach((v) => v.setSecure(value))
    return this
  }

  /**
   * Set secret for signing and unsigning cookies.
   *
   * @param value - Secret value.
   */
  setSecret (value: string): this {
    this.secret = value
    return this
  }

  /**
   * Set the default options of the collection, and apply them to every cookie in it.
   *
   * A default only fills in what a cookie was not given: the option a cookie carries, from the call
   * that added it (or from `clearCookie`, which expires it with `maxAge: -1`), always wins. An option
   * left `undefined` counts as not given, so it cannot switch a default such as `secure` off.
   *
   * @param options - The default cookie options.
   */
  setOptions (options: CookieOptions): this {
    this.options = options
    this.cookies.forEach((cookie, name) => this.cookies.set(name, Cookie.create(name, cookie.value, { ...options, ...given(cookie.options) })))
    return this
  }

  /**
   * Parse the cookies from a string.
   *
   * @param cookie - String cookie from header.
   */
  private parse (cookie?: string): Map<string, Cookie> {
    if (typeof cookie !== 'string') { return new Map() }

    return new Map(
      Object
        .entries(parse(cookie))
        .filter(([, value]) => this.isTrusted(value))
        .map(([name, value]) => [name, this.deserializeCookieValue(name, value, this.options, this.secret)])
    )
  }

  /**
   * Whether a cookie of the request may be read at all.
   *
   * With a signing secret, every cookie the server sets is signed (`Cookie.serialize`), so one that
   * arrives unsigned was not set by the server: the client wrote it, or another site on the domain
   * did. Read as a plain value, `sid=user-1` handed an application that trusts a signed cookie the
   * identifier a stranger typed. Such a cookie is ignored, as if it had not been sent. A cookie whose
   * signature does not verify is another matter, a tampered request (see `deserializeCookieValue`).
   *
   * Without a signing secret nothing is signed, and every cookie is a plain one.
   *
   * @param value - The raw value of the cookie, as it came in the header.
   * @returns `true` unless a secret is configured and the value is not signed.
   */
  private isTrusted (value: unknown): boolean {
    return !isSignableCookieSecret(this.secret) || isCookieValueSigned(value)
  }

  /**
   * Deserialize the cookie value.
   *
   * @param name - Cookie name.
   * @param rawValue - Cookie raw value.
   * @param secret - Optional secret for unsigning.
   * @returns A new cookie instance.
   */
  private deserializeCookieValue (name: string, rawValue: unknown, options: CookieOptions, secret?: string): Cookie {
    let value = rawValue

    // Only verify a signature when a strong secret is present; otherwise the signed value is
    // left opaque (never unsigned with a weak/empty key).
    if (isSignableCookieSecret(secret) && isCookieValueSigned(value)) {
      value = unsignCookieValue(value, secret)
      if (value === false) {
        // The client sent it: a signature that does not verify is a tampered request, not a fault of the server.
        throw new CookieError('Failed to unsign the value.', { statusCode: 400 })
      }
    }

    if (isCookieValueSerialized(value)) {
      value = JSON.parse(value.replace('$$j$$:', ''))
    }

    return Cookie.create(name, value, options)
  }
}
