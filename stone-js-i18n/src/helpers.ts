import { I18nError } from './errors/I18nError'
import { II18n, Locale } from './declarations'

/** A duck-typed event carrying request-scoped metadata. */
interface MetadataEvent {
  getMetadataValue?: <T = unknown>(key: string, fallback?: T) => T | undefined
}

/**
 * The locale resolved for a request (set by `SetLocaleMiddleware`).
 *
 * @param event - The incoming event.
 * @returns The request locale, or `undefined` when unresolved.
 */
export function localeFromEvent (event: MetadataEvent): Locale | undefined {
  return event.getMetadataValue?.<Locale>('locale')
}

/**
 * The request-bound translator for an event, set by `SetLocaleMiddleware`.
 *
 * There is no other translator to fall back on: nothing in the process keeps one, and guessing one
 * would answer a request in the language of whichever event came last.
 *
 * @param event - The incoming event.
 * @returns A translator bound to the request locale.
 * @throws {I18nError} When the event carries none, which means the middleware did not run for it.
 */
export function translatorFor (event: MetadataEvent): II18n {
  const translator = event.getMetadataValue?.<II18n>('i18n')

  if (translator === undefined) {
    throw new I18nError(
      'This event has no translator: `SetLocaleMiddleware` did not run for it. ' +
      'Register it (it is part of `i18nBlueprint`), or take the service from the container with `constructor ({ i18n })`.'
    )
  }

  return translator
}
