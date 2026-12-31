import { I18nManager } from '../I18nManager'
import { negotiate, resolveLocale } from '../resolveLocale'
import { I18nOptions, Locale, LocaleAwareEvent, LocaleResolutionOptions } from '../declarations'
import { IBlueprint, IContainer, IncomingEvent, ILogger, NextMiddleware, OutgoingResponse, type MetaMiddleware } from '@stone-js/core'

/**
 * Duck-typed router, so i18n never imports `@stone-js/router` (stays platform-agnostic).
 *
 * One method, not three: the router owns the find-bind-read dance behind `findParam`, and every
 * `@stone-js/*` package ships in lockstep, so the router this runs with always has it. Re-doing the
 * dance here would be doing the router's job a second time, worse: without the per-event memoization
 * the router keeps.
 */
interface RouterLike {
  findParam: <T = string>(event: unknown, name: string, fallback?: T) => Promise<T | undefined>
}

/** How much of a locale somebody else wrote is worth putting in a log line. */
const MAX_LOGGED = 64

/**
 * A response that can announce the request headers it depends on to caches. The HTTP response of
 * `@stone-js/http-core` is one (`addVary` merges into any `Vary` already set); any other response is
 * left alone, so i18n stays platform-agnostic.
 */
interface VaryAware {
  addVary?: (field: string) => unknown
}

/**
 * Kernel middleware that resolves the request locale and scopes i18n to it.
 *
 * Resolution: a path-based locale via the router (a `:lang` route param) when a `param` is
 * configured and the router is available in the container — isomorphic, works on the backend and the
 * frontend — then the event sources (custom headers → query → cookie → `Accept-Language` → the
 * event's locale → fallback). The result is stored on the event: `locale` (the string) and `i18n` (a
 * request-bound, concurrency-safe translator). Read them via `translatorFor`/`localeFromEvent`.
 *
 * The request's own i18n instance is moved to that locale too, so code that never sees the event still
 * translates in the caller's language: an injected `{ i18n }`, the `i18next` binding, the helpers. That
 * is sound here and would not be in a framework with a long-lived container, because Stone.js builds
 * the kernel and its container per event: the instance being moved belongs to this request only.
 *
 * A locale that may have been negotiated from `Accept-Language` makes the response depend on that
 * header, so an HTTP response carries `Vary: Accept-Language` (merged into any `Vary` already set):
 * without it a shared cache (a CDN, a reverse proxy) stores the first caller's language under the URL
 * and serves it to everyone. A locale carried by the route (`param`) does not vary with the header.
 */
export class SetLocaleMiddleware {
  private readonly i18n: I18nManager
  private readonly container: IContainer
  private readonly options: LocaleResolutionOptions
  /**
   * The locale the application was configured with, read once.
   *
   * The last resort of the resolution chain, and read here rather than from the instance on purpose:
   * the instance is moved to each request's locale, so asking it would make one caller's language the
   * next caller's default. That cannot happen on a per-request kernel, and it is exactly what would
   * happen wherever an instance outlives one event, a browser application above all.
   */
  private readonly configuredLocale: Locale

  /**
   * @param dependencies - Auto-wired container services.
   */
  constructor ({ i18n, blueprint, container }: { i18n: I18nManager, blueprint: IBlueprint, container: IContainer }) {
    this.i18n = i18n
    this.container = container
    this.configuredLocale = i18n.configuredLocale
    const config = blueprint.get<I18nOptions>('stone.i18n', {})
    const fallback = Array.isArray(config.fallbackLocale) ? config.fallbackLocale[0] : config.fallbackLocale
    this.options = {
      locales: config.locales,
      // May be undefined: then `handle` falls back to the service's active locale.
      fallbackLocale: fallback ?? config.locale,
      param: config.param,
      headers: config.headers,
      query: config.query,
      cookie: config.cookie,
      acceptLanguage: config.acceptLanguage,
      resolver: config.resolver
    }
  }

  /**
   * @param event - The incoming event.
   * @param next - The next middleware.
   * @returns The outgoing response.
   */
  async handle (event: IncomingEvent, next: NextMiddleware<IncomingEvent, OutgoingResponse>): Promise<OutgoingResponse> {
    const routeLocale = await this.localeFromRoute(event)
    const locale = routeLocale ??
      resolveLocale(event as LocaleAwareEvent, this.options, (candidate) => { this.leftOut(candidate) }) ??
      this.configuredLocale

    // Lazy catalogs: import the active locale before the handler renders, so there is no flash of
    // untranslated keys. A no-op unless `stone.i18n.loaders` were configured.
    await this.i18n.loadLocale(locale)

    // The request's own instance is moved to that locale, so everything that reads i18n without being
    // handed the event reads the right one: a service with `constructor ({ i18n })`, the `i18next`
    // binding, the `t()` helpers. It is the request's instance and nobody else's, because the kernel
    // and its container are built per event, which is what makes this safe rather than a leak between
    // concurrent requests.
    await this.i18n.setLocale(locale)

    event.setMetadataValue('locale', locale)
    // Still a bound clone on the event: it needs no ambient state at all, which is what keeps a page
    // rendered off the event correct even if something later moves the instance.
    event.setMetadataValue('i18n', this.i18n.forLocale(locale))

    const response = await next(event)

    if (routeLocale === undefined && this.mayNegotiateAcceptLanguage(event)) {
      (response as VaryAware).addVary?.('Accept-Language')
    }

    return response
  }

  /**
   * Say that a locale a caller wrote was not used because it is not a language tag.
   *
   * It is the caller's mistake or their probing, not the application's: `info`, never an error, and
   * cut short because the text is whatever the caller sent.
   *
   * @param candidate - The text that was left out.
   */
  private leftOut (candidate: string): void {
    if (!this.container.bound('logger')) { return }

    this.container.make<ILogger>('logger').info(
      '[@stone-js/i18n] a requested locale is not a valid language tag, so it was ignored: the next source, or the default locale, is used',
      { locale: candidate.length > MAX_LOGGED ? `${candidate.slice(0, MAX_LOGGED)}…` : candidate }
    )
  }

  /**
   * Whether the locale of this event may have been read from `Accept-Language`: the negotiation is
   * on, there are supported locales to negotiate against, and the event can read the header.
   *
   * It does not matter whether the header was present or whether it won over a cookie or a query
   * parameter: the answer could have been different for another header, and that is what a cache must
   * be told.
   *
   * @param event - The incoming event.
   * @returns True when the response depends on `Accept-Language`.
   */
  private mayNegotiateAcceptLanguage (event: IncomingEvent): boolean {
    return this.options.acceptLanguage !== false &&
      (this.options.locales?.length ?? 0) > 0 &&
      typeof (event as LocaleAwareEvent).acceptsLanguages === 'function'
  }

  /**
   * Resolve a path-based locale (`:lang` route param). No-op unless a `param` is configured and the
   * router is bound; best-effort (any failure falls back to the event sources).
   *
   * @param event - The incoming event.
   * @returns The route locale, or `undefined`.
   */
  private async localeFromRoute (event: IncomingEvent): Promise<Locale | undefined> {
    if (this.options.param === undefined || !this.container.bound('router')) { return undefined }

    try {
      // The router does the whole dance: find, bind, read, memoized per event. Best-effort on
      // purpose, since a locale is a preference and never a reason to fail a request.
      const router = this.container.make<RouterLike>('router')
      return negotiate(await router.findParam<string>(event, this.options.param), this.options.locales, (candidate) => { this.leftOut(candidate) })
    } catch {
      return undefined
    }
  }
}

/**
 * Meta middleware for resolving the request locale.
 */
export const MetaSetLocaleMiddleware: MetaMiddleware<IncomingEvent, OutgoingResponse> = { module: SetLocaleMiddleware, isClass: true }
