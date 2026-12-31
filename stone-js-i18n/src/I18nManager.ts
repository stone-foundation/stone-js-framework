import { createInstance, type i18n as I18nextInstance } from 'i18next'
import { I18nError } from './errors/I18nError'
import { normalizeTranslations, parseResourcePath } from './loadTranslations'
import { II18n, I18nOptions, Locale, Resources, TranslateOptions, Translations, Translator } from './declarations'

/** A lazy catalog loader map: `path -> () => import(...)`. */
type LocaleLoaders = Record<string, () => Promise<unknown>>

/**
 * The public methods of the service. `II18n` types them as function properties, so they are meant to
 * be taken out of the instance (`const { t } = i18n`, `translate = i18n.t`): each one is bound to its
 * instance when the instance is built.
 */
const PUBLIC_METHODS = [
  't', 'has', 'items', 'object', 'getLocale', 'setLocale', 'forLocale', 'forNamespace', 'loadLocale', 'addResources',
  'number', 'compact', 'currency', 'percent', 'dir', 'date', 'relativeTime', 'list'
] as const

/**
 * Everything a translator is made of. A bound clone (`forLocale`, `forNamespace`) is the same state
 * with one field changed, so the whole record is copied by one function and a field added later
 * cannot be forgotten by one of the clones.
 */
interface I18nState {
  /** The underlying i18next instance, shared by every clone. */
  i18next: I18nextInstance
  /** When set, the translator is locked to that locale (request scope). */
  boundLocale?: Locale
  /** When set, lookups default to these namespaces (first one wins). */
  boundNamespaces?: string[]
  /** Default IANA time zone for date formatting. */
  timeZone?: string
  /** Lazy catalog loaders, shared across clones. */
  loaders?: LocaleLoaders
  /** The locales already loaded, shared across clones so a catalog loads once. */
  loaded?: Set<Locale>
  /** The fallback locale, loaded alongside the active one for cross-locale fallback. */
  fallbackLocale?: Locale
  /** The locale the application was configured with, which never moves. */
  configuredLocale: Locale
}

/**
 * The i18n service: a thin, platform-agnostic Stone.js API over [i18next](https://www.i18next.com).
 *
 * It knows nothing about HTTP/CLI/browser. The same instance serves the whole app; per request,
 * derive a locale-bound translator with {@link forLocale} (uses i18next's `getFixedT`, so it never
 * mutates the shared instance and stays concurrency-safe on the server), and bind it to the
 * namespaces a view reads with {@link forNamespace}. On the frontend, switch the active locale with
 * {@link setLocale}. Formatting uses the native `Intl` APIs.
 */
export class I18nManager implements II18n {
  private static instance?: I18nManager

  private readonly i18next: I18nextInstance
  private readonly boundLocale?: Locale
  private readonly boundNamespaces?: string[]
  private readonly timeZone?: string
  private readonly loaders?: LocaleLoaders
  private readonly loaded: Set<Locale>
  private readonly fallbackLocale?: Locale
  private readonly declaredLocale: Locale

  /**
   * @param state - The translator's state (see `I18nState`).
   */
  private constructor (state: I18nState) {
    this.i18next = state.i18next
    this.boundLocale = state.boundLocale
    this.boundNamespaces = state.boundNamespaces
    this.timeZone = state.timeZone
    this.loaders = state.loaders
    this.loaded = state.loaded ?? new Set<Locale>()
    this.fallbackLocale = state.fallbackLocale
    this.declaredLocale = state.configuredLocale

    const self = this as unknown as Record<string, (...args: unknown[]) => unknown>
    PUBLIC_METHODS.forEach((name) => { self[name] = self[name].bind(this) })
  }

  /**
   * The locale the application was configured with, which never moves.
   *
   * Distinct from {@link getLocale}, which answers what is active now: moving the instance to a
   * caller's language must not turn that caller's language into the next one's default. Anything
   * choosing a last resort reads this, not the live value.
   *
   * @returns The configured locale.
   */
  get configuredLocale (): Locale {
    return this.declaredLocale
  }

  /**
   * Create and synchronously initialise the service from its options.
   *
   * @param options - The i18n options (`stone.i18n.*`).
   * @returns A ready-to-use I18nManager instance.
   */
  static create (options: I18nOptions = {}): I18nManager {
    const instance = createInstance()
    const resources: Resources = options.resources ?? {}
    const defaultNS = options.defaultNamespace ?? 'translation'
    const missing = options.missing
    const onMissingKey = options.onMissingKey

    const fallback = Array.isArray(options.fallbackLocale) ? options.fallbackLocale[0] : options.fallbackLocale

    let parseMissingKeyHandler: ((key: string) => string) | undefined
    if (missing === 'empty') {
      parseMissingKeyHandler = () => ''
    } else if (typeof missing === 'function') {
      parseMissingKeyHandler = (key: string): string => missing(key, instance.language, defaultNS)
    }

    void instance.init({
      lng: options.locale ?? 'en',
      fallbackLng: options.fallbackLocale ?? 'en',
      defaultNS,
      ns: collectNamespaces(resources, defaultNS),
      resources: resources as Record<string, Record<string, Translations>>,
      initAsync: false,
      returnNull: false,
      interpolation: {
        prefix: options.interpolation?.prefix ?? '{{',
        suffix: options.interpolation?.suffix ?? '}}',
        escapeValue: options.interpolation?.escapeValue ?? false
      },
      parseMissingKeyHandler,
      // Dev aid: notify on missing keys so untranslated strings surface during development.
      saveMissing: onMissingKey !== undefined,
      missingKeyHandler: onMissingKey !== undefined
        ? (lngs: readonly string[], ns: string, key: string): void => onMissingKey(key, lngs[0], ns)
        : undefined
    })

    return new I18nManager({
      i18next: instance,
      timeZone: options.timeZone,
      loaders: options.loaders,
      fallbackLocale: fallback,
      configuredLocale: instance.language
    })
  }

  /**
   * Publish a process-wide instance, so the standalone `t()` helper can reach it (frontend /
   * imperative use). The service provider calls this on registration.
   *
   * @param instance - The instance to publish.
   */
  static setInstance (instance: I18nManager): void {
    I18nManager.instance = instance
  }

  /**
   * The process-wide instance.
   *
   * @returns The published instance.
   * @throws {I18nError} When no instance has been published yet.
   */
  static getInstance (): I18nManager {
    if (I18nManager.instance === undefined) {
      throw new I18nError('No i18n instance available. Register `i18nBlueprint` first.')
    }
    return I18nManager.instance
  }

  /** The locale this translator resolves against. */
  get locale (): Locale {
    return this.getLocale()
  }

  /** The underlying i18next instance, for direct/advanced use (also bound in the container as `i18next`). */
  get raw (): I18nextInstance {
    return this.i18next
  }

  /**
   * Translate `key`, with interpolation, pluralization (`count`) and fallback.
   *
   * @param key - The translation key (optionally `namespace:key`).
   * @param options - Interpolation values, `count`, `ns`, `defaultValue`, one-off `locale`. An explicit
   *   `ns` (a name or a list) wins over the namespaces this translator was bound to.
   * @returns The translated string.
   */
  t (key: string, options: TranslateOptions = {}): string {
    const { locale, ns, ...rest } = options
    const fixedT = this.i18next.getFixedT(locale ?? this.getLocale(), this.namespacesFor(ns))
    return String(fixedT(key, rest))
  }

  /**
   * Whether `key` exists for the resolved locale and namespace(s).
   *
   * @param key - The translation key.
   * @param options - Optional `ns` (a name or a list) and `locale` overrides.
   * @returns True when the key resolves.
   */
  has (key: string, options: { ns?: string | string[], locale?: Locale } = {}): boolean {
    return this.i18next.exists(key, { lng: options.locale ?? this.getLocale(), ns: this.namespacesFor(options.ns) ?? undefined })
  }

  /**
   * A list stored in the catalog, for structured data a sentence cannot carry: FAQ entries, a row of
   * cards, a list of links.
   *
   * The value is read through the same lookup as {@link t}, so the fallback locale and a namespace
   * list resolve exactly as they do for a string: the first namespace holding the key wins, and
   * within it a locale that lacks the key falls back as configured. The structure comes from one
   * locale as a whole, it is never merged entry by entry across locales.
   *
   * It reads an array, or an object whose keys are `0`, `1`, ... (returned in numeric order). Anything
   * else, a missing key included, gives `[]`. Interpolation is not applied to the values: there are no
   * parameters to apply, so a `{{name}}` placeholder comes back untouched. Use {@link t} for a string.
   *
   * @param key - The key of the list (a dotted path, optionally `namespace:key`).
   * @param options - Optional `ns` (a name or a list) and `locale` overrides.
   * @returns A fresh array, safe to mutate.
   *
   * @example
   * ```typescript
   * // en/faq.json: { "items": [{ "q": "Is it free?", "a": "Yes." }] }
   * const faq = translatorFor(event).forNamespace('faq').items<{ q: string, a: string }>('items')
   * ```
   */
  items<T = Record<string, string>>(key: string, options: { ns?: string | string[], locale?: Locale } = {}): T[] {
    const value = this.structured(key, options)
    if (Array.isArray(value)) { return value as T[] }
    if (!isPlainObject(value)) { return [] }

    const indexes = Object.keys(value)
    if (!indexes.every((index) => /^\d+$/.test(index))) { return [] }
    // `Object.keys` hands out a fresh array, so ordering it in place touches nothing the caller holds.
    indexes.sort((a, b) => Number(a) - Number(b))
    return indexes.map((index) => value[index] as T)
  }

  /**
   * An object stored in the catalog, for structured data that is not a list: a call to action with
   * its label and link, the parts of a card.
   *
   * Resolved like {@link items} and {@link t}: same fallback locale, same namespace order. A missing
   * key, or a key that holds a string or a list, gives `{}`. Interpolation is not applied to the
   * values.
   *
   * @param key - The key of the object (a dotted path, optionally `namespace:key`).
   * @param options - Optional `ns` (a name or a list) and `locale` overrides.
   * @returns A fresh object, safe to mutate.
   *
   * @example
   * ```typescript
   * // en/landing.json: { "hero": { "cta": { "label": "Start", "href": "/docs" } } }
   * const cta = translatorFor(event).forNamespace('landing').object<{ label: string, href: string }>('hero.cta')
   * ```
   */
  object<T = Record<string, string>>(key: string, options: { ns?: string | string[], locale?: Locale } = {}): T {
    const value = this.structured(key, options)
    return (isPlainObject(value) ? value : {}) as T
  }

  /**
   * Read what is stored at `key`, through the lookup {@link t} uses.
   *
   * i18next answers a missing key with the key itself (or whatever `missing` renders), and a key that
   * holds a sentence with that sentence: both are strings, which the callers do not take for
   * structured data.
   *
   * @param key - The key.
   * @param options - Optional `ns` and `locale` overrides.
   * @returns The stored array or object, or a string when there is none.
   */
  private structured (key: string, options: { ns?: string | string[], locale?: Locale }): unknown {
    return this.i18next.getFixedT(options.locale ?? this.getLocale(), this.namespacesFor(options.ns))(key, { returnObjects: true })
  }

  /**
   * The namespaces a lookup runs against: the call's own, else the ones this translator is bound to,
   * else (`null`) the default namespace.
   *
   * @param ns - The call's `ns` override.
   * @returns What to hand i18next.
   */
  private namespacesFor (ns?: string | string[]): string | string[] | null {
    if (typeof ns === 'string') { return ns }
    if (ns !== undefined && ns.length > 0) { return ns }
    return this.boundNamespaces ?? null
  }

  /**
   * The current locale (the bound one, or the shared instance's active language).
   *
   * @returns The locale.
   */
  getLocale (): Locale {
    return this.boundLocale ?? this.i18next.language
  }

  /**
   * Change the active locale of the shared instance (frontend / single-user contexts).
   *
   * @param locale - The new locale.
   */
  async setLocale (locale: Locale): Promise<void> {
    await this.i18next.changeLanguage(locale)
  }

  /**
   * A request-scoped translator bound to `locale`, without mutating the shared instance.
   *
   * Keeps the namespaces this translator is bound to, so `forNamespace('a').forLocale('fr')` and
   * `forLocale('fr').forNamespace('a')` are the same translator.
   *
   * @param locale - The locale to bind.
   * @returns A locale-bound translator, callable: `t('key')`.
   */
  forLocale (locale: Locale): I18nManager & Translator {
    return this.derive({ boundLocale: locale })
  }

  /**
   * A translator whose lookups default to `ns`, without mutating the shared instance.
   *
   * It is a sibling of {@link forLocale}: the same i18next instance, locale binding, loaders and
   * loaded-set, so it is as cheap to create per render as per request. `t`, `has`, {@link items} and
   * {@link object} look in these namespaces when the call names none (a list is tried in order, the
   * first one holding the key wins); a call that passes its own `ns` still wins. Keeps the locale this
   * translator is bound to. Binding again replaces the previous binding, it does not add to it, and an
   * empty list, or none at all, goes back to the default namespace (the translator is still callable).
   *
   * @param ns - A namespace, a list of them, or nothing for the default namespace.
   * @returns A namespace-bound translator, callable: `t('key')`.
   *
   * @example
   * ```typescript
   * // constructor ({ i18n }) { this.i18n = i18n }
   * const t = this.i18n.forNamespace(['landing', 'common'])
   * t('hero.title')                // landing first, then common
   * t('hero.title', { ns: 'seo' }) // an explicit ns wins
   * t.items('faq.items')           // a list stored in the catalog
   * t.currency(19.9, 'EUR')        // everything the service does is on it
   * ```
   */
  forNamespace (ns?: string | string[]): I18nManager & Translator {
    const namespaces = toNamespaceList(ns)
    return this.derive({ boundNamespaces: namespaces.length > 0 ? namespaces : undefined })
  }

  /**
   * A translator with the same state as this one, but for the fields given.
   *
   * @param changes - The state to override.
   * @returns The new translator, callable.
   */
  private derive (changes: Partial<I18nState>): I18nManager & Translator {
    return callable(new I18nManager({
      i18next: this.i18next,
      boundLocale: this.boundLocale,
      boundNamespaces: this.boundNamespaces,
      timeZone: this.timeZone,
      loaders: this.loaders,
      loaded: this.loaded,
      fallbackLocale: this.fallbackLocale,
      configuredLocale: this.declaredLocale,
      ...changes
    }))
  }

  /**
   * Lazily load a locale's catalog (and the fallback locale's) into the shared instance.
   *
   * A no-op unless lazy {@link I18nOptions.loaders} were configured. It imports only the files that
   * belong to `locale` (and, once, the fallback locale), on demand, and merges them via
   * {@link addResources}. Because {@link SetLocaleMiddleware} awaits it before the handler runs, the
   * active catalog is present at first render, so there is no flash of untranslated keys. Idempotent:
   * a locale is loaded at most once, and dynamic imports are memoised by the runtime.
   *
   * @param locale - The locale to load.
   */
  async loadLocale (locale: Locale): Promise<void> {
    if (this.loaders === undefined) { return }
    await this.loadCatalog(locale)
    if (this.fallbackLocale !== undefined && this.fallbackLocale !== locale) {
      await this.loadCatalog(this.fallbackLocale)
    }
  }

  /**
   * Import and merge every lazy loader that belongs to a single locale, once.
   *
   * @param locale - The locale to load.
   */
  private async loadCatalog (locale: Locale): Promise<void> {
    if (this.loaders === undefined || this.loaded.has(locale)) { return }

    const matched = Object.entries(this.loaders)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([path, load]) => ({ parsed: parseResourcePath(path), load }))
      .filter((entry): entry is { parsed: { locale: Locale, namespace: string }, load: () => Promise<unknown> } =>
        entry.parsed?.locale === locale)

    // Imported in parallel, merged in path order: two catalogues can carry the same namespace for a
    // locale (a shared `common` plus a module's own), and a conflicting key must not resolve by
    // whichever import happened to settle first.
    const bundles = await Promise.all(matched.map(async ({ parsed, load }) => ({
      namespace: parsed.namespace, translations: normalizeTranslations(await load())
    })))

    for (const { namespace, translations } of bundles) {
      this.addResources(locale, namespace, translations)
    }

    this.loaded.add(locale)
  }

  /**
   * Register or merge a namespace bundle at runtime.
   *
   * @param locale - The locale.
   * @param namespace - The namespace.
   * @param resources - The translations to merge.
   */
  addResources (locale: Locale, namespace: string, resources: Translations): void {
    this.i18next.addResourceBundle(locale, namespace, resources, true, true)
  }

  /**
   * Format a number for the active locale.
   *
   * @param value - The number.
   * @param options - `Intl.NumberFormat` options.
   * @returns The formatted number.
   */
  number (value: number, options?: Intl.NumberFormatOptions): string {
    return new Intl.NumberFormat(this.getLocale(), options).format(value)
  }

  /**
   * Format a number in compact notation (1000 → "1K", 1.5e6 → "1.5M"), locale-aware.
   *
   * @param value - The number.
   * @param options - `Intl.NumberFormat` options.
   * @returns The compact number.
   */
  compact (value: number, options?: Intl.NumberFormatOptions): string {
    return this.number(value, { notation: 'compact', ...options })
  }

  /**
   * Format a monetary amount for the active locale.
   *
   * @param value - The amount.
   * @param currency - The ISO 4217 currency code (e.g. `'EUR'`).
   * @param options - `Intl.NumberFormat` options.
   * @returns The formatted amount.
   */
  currency (value: number, currency: string, options?: Intl.NumberFormatOptions): string {
    return this.number(value, { style: 'currency', currency, ...options })
  }

  /**
   * Format a ratio as a percentage (e.g. `percent(0.25)` → "25%").
   *
   * @param value - The ratio (0–1).
   * @param options - `Intl.NumberFormat` options.
   * @returns The formatted percentage.
   */
  percent (value: number, options?: Intl.NumberFormatOptions): string {
    return this.number(value, { style: 'percent', ...options })
  }

  /**
   * The writing direction of a locale — `'rtl'` for Arabic/Hebrew/Farsi/Urdu/…, otherwise `'ltr'`.
   * Use it for the document's `dir` attribute.
   *
   * @param locale - The locale (defaults to the active one).
   * @returns The direction.
   */
  dir (locale: Locale = this.getLocale()): 'ltr' | 'rtl' {
    return RTL_LANGUAGES.has(locale.split('-')[0].toLowerCase()) ? 'rtl' : 'ltr'
  }

  /**
   * Format a date for the active locale.
   *
   * @param value - A `Date`, timestamp or date string.
   * @param options - `Intl.DateTimeFormat` options.
   * @returns The formatted date.
   */
  date (value: Date | number | string, options?: Intl.DateTimeFormatOptions): string {
    return new Intl.DateTimeFormat(this.getLocale(), { timeZone: this.timeZone, ...options }).format(new Date(value))
  }

  /**
   * Format a relative time (e.g. "in 3 days") for the active locale.
   *
   * @param value - The signed amount.
   * @param unit - The unit (e.g. `'day'`).
   * @param options - `Intl.RelativeTimeFormat` options.
   * @returns The formatted relative time.
   */
  relativeTime (value: number, unit: Intl.RelativeTimeFormatUnit, options?: Intl.RelativeTimeFormatOptions): string {
    return new Intl.RelativeTimeFormat(this.getLocale(), options).format(value, unit)
  }

  /**
   * Format a list (e.g. "a, b and c") for the active locale.
   *
   * @param values - The list items.
   * @param options - `Intl.ListFormat` options.
   * @returns The formatted list.
   */
  list (values: Iterable<string>, options?: Intl.ListFormatOptions): string {
    return new Intl.ListFormat(this.getLocale(), options).format(values)
  }
}

/**
 * Whether a value is a plain object (not an array, not null).
 *
 * @param value - The value to test.
 * @returns True for `{}`-like values.
 */
function isPlainObject (value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * The namespaces a caller named, as a list of its own.
 *
 * @param ns - A namespace, a list of them, or nothing.
 * @returns A new array: empty for nothing, one entry for a name, a copy for a list.
 */
function toNamespaceList (ns?: string | string[]): string[] {
  if (ns === undefined) { return [] }
  return typeof ns === 'string' ? [ns] : [...ns]
}

/** Base languages written right-to-left. */
const RTL_LANGUAGES = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi', 'dv', 'ckb'])

/**
 * Collect every namespace present across all locales, always including the default one.
 *
 * @param resources - The resource map.
 * @param defaultNS - The default namespace.
 * @returns The unique namespace list.
 */
export function collectNamespaces (resources: Resources, defaultNS: string): string[] {
  const namespaces = new Set<string>([defaultNS])
  for (const locale of Object.values(resources)) {
    for (const namespace of Object.keys(locale)) {
      namespaces.add(namespace)
    }
  }
  return [...namespaces]
}

/**
 * A translator as a function: calling it is `manager.t(...)`, and every other member is the manager's.
 *
 * A proxy over a function, so the manager keeps being a plain object that nothing mistakes for a
 * factory, while what it hands out for a view reads as `t('hero.title')`. Members are looked up on the
 * manager at the time they are read, so `t.locale` follows a locale moved by the middleware, and a method
 * pulled off it (`const { items } = t`) still works because it stays bound to the manager.
 *
 * @param manager - The derived translator to call through.
 * @returns The callable translator.
 */
function callable (manager: I18nManager): I18nManager & Translator {
  const translate = (key: string, options?: TranslateOptions): string => manager.t(key, options)

  return new Proxy(translate, {
    get: (_target, property) => {
      const member = Reflect.get(manager, property, manager) as unknown
      return typeof member === 'function' ? member.bind(manager) : member
    },
    has: (_target, property) => property in manager,
    getPrototypeOf: () => I18nManager.prototype
  }) as unknown as I18nManager & Translator
}
