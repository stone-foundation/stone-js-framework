import { LocaleAwareEvent, LocaleResolutionOptions, Locale } from './declarations'

/** Custom request headers checked first, in order. Explicit, forward-looking, framework-neutral. */
export const DEFAULT_LOCALE_HEADERS: string[] = ['x-locale', 'x-lang', 'x-language']

/**
 * Resolve the locale for a request, platform-agnostically.
 *
 * Order (first match wins): a custom `resolver` → custom headers (`x-locale`/`x-lang`/`x-language`)
 * → query string → cookie → the standard `Accept-Language` negotiation → the event's own locale →
 * `fallbackLocale`. Every candidate is negotiated against the supported `locales` (exact tag, then
 * base language, e.g. `fr-CA` → `fr`), so an unsupported locale never leaks through.
 *
 * A candidate that is not a well-formed language tag (`xx_yy`, `!!!`, 300 letters) is left out like an
 * unsupported one, so a locale that cannot be formatted with never becomes the locale of a request.
 *
 * @param event - The (duck-typed) incoming event.
 * @param options - The resolution options.
 * @param onInvalid - Told about each candidate left out for not being a language tag.
 * @returns The resolved locale, or `undefined` when nothing matches and no fallback is set.
 */
export function resolveLocale (
  event: LocaleAwareEvent,
  options: LocaleResolutionOptions = {},
  onInvalid?: (candidate: string) => void
): Locale | undefined {
  const locales = options.locales

  const fromResolver = options.resolver !== undefined ? negotiate(options.resolver(event, options), locales, onInvalid) : undefined
  if (fromResolver !== undefined) { return fromResolver }

  for (const candidate of collectCandidates(event, options)) {
    const resolved = negotiate(candidate, locales, onInvalid)
    if (resolved !== undefined) { return resolved }
  }

  return fromAcceptLanguage(event, options) ?? negotiate(event.locale, locales, onInvalid) ?? options.fallbackLocale
}

/**
 * Gather the ordered explicit candidates: route param → custom headers → query → cookie.
 *
 * @param event - The incoming event.
 * @param options - The resolution options.
 * @returns The raw candidates, in priority order.
 */
function collectCandidates (event: LocaleAwareEvent, options: LocaleResolutionOptions): Array<string | undefined> {
  const candidates: Array<string | undefined> = []

  if (options.param !== undefined) {
    candidates.push(event.getParam?.<string>(options.param))
  }
  for (const header of options.headers ?? DEFAULT_LOCALE_HEADERS) {
    candidates.push(event.getHeader?.<string>(header))
  }
  if (options.query !== false) {
    candidates.push(event.get?.<string | undefined>(options.query ?? 'lang', undefined))
  }
  if (options.cookie !== false) {
    candidates.push(cookieText(event.getCookie?.<unknown>(options.cookie ?? 'locale')))
  }

  return candidates
}

/**
 * The text a cookie holds, when it holds one.
 *
 * An HTTP event answers `getCookie` with the `Cookie` it parsed, whose text is its `value`; an event
 * built by hand may answer the text itself. A cookie can also hold more than text (a `$$j$$:` value is
 * parsed into the JSON it carries), and such a cookie is no locale. It is left out like an unsupported
 * one, because a locale is a preference and never a reason to fail a request.
 *
 * @param cookie - What `getCookie` answered.
 * @returns The text, or `undefined`.
 */
function cookieText (cookie: unknown): string | undefined {
  const value = typeof cookie === 'object' && cookie !== null && 'value' in cookie ? cookie.value : cookie
  return typeof value === 'string' ? value : undefined
}

/**
 * Negotiate the standard `Accept-Language` header against the supported locales.
 *
 * @param event - The incoming event.
 * @param options - The resolution options.
 * @returns The negotiated locale, or `undefined`.
 */
function fromAcceptLanguage (event: LocaleAwareEvent, options: LocaleResolutionOptions): Locale | undefined {
  const locales = options.locales
  if (options.acceptLanguage === false || event.acceptsLanguages === undefined || locales === undefined || locales.length === 0) {
    return undefined
  }

  const negotiated = event.acceptsLanguages(...locales)
  const value = typeof negotiated === 'string' ? negotiated : negotiated?.value
  return value !== undefined && value !== '' ? value : undefined
}

/**
 * Validate/normalise a candidate against the supported locales (exact tag, then base language,
 * e.g. `fr-CA` → `fr`). When no locales restrict it, the candidate is accepted as written provided
 * it is a well-formed language tag: anything else would make `Intl` throw the first time it is used.
 *
 * @param candidate - The raw candidate.
 * @param locales - The supported locales (unrestricted when omitted/empty).
 * @param onInvalid - Told about a candidate left out for not being a language tag.
 * @returns The accepted locale, or `undefined`.
 */
export function negotiate (candidate: string | undefined, locales?: Locale[], onInvalid?: (candidate: string) => void): Locale | undefined {
  if (candidate === undefined || candidate.trim() === '') { return undefined }

  const normalized = candidate.trim()
  if (locales === undefined || locales.length === 0) {
    if (isLanguageTag(normalized)) { return normalized }
    onInvalid?.(normalized)
    return undefined
  }
  if (locales.includes(normalized)) { return normalized }

  const base = normalized.split('-')[0].toLowerCase()
  return locales.find((locale) => locale.toLowerCase() === base || locale.toLowerCase().split('-')[0] === base)
}

/**
 * Whether a text is a well-formed BCP 47 language tag, the only thing `Intl` accepts as a locale.
 *
 * @param tag - The text.
 * @returns True when `Intl` can be given it.
 */
function isLanguageTag (tag: string): boolean {
  try {
    return Intl.getCanonicalLocales(tag).length > 0
  } catch {
    return false
  }
}
