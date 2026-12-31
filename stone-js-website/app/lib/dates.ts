import type { Translator } from '@stone-js/i18n'

/**
 * A calendar day written for the visitor's language.
 *
 * The names of the day, the month and the year come from `Intl` (through the translator), and the order they come in
 * is the catalog's: `date.pattern` in the catalog of the namespace `t` is bound to (`{{day}} {{month}} {{year}}`). The
 * day is read as UTC, so the server and the browser, in any time zone, write the same day.
 *
 * @param t - A translator bound to a namespace that has `date.pattern`.
 * @param iso - The day, `YYYY-MM-DD`.
 * @param month - How the month is written.
 * @returns The day, for example `22 Jul 2026`.
 */
export function calendarDate (t: Translator, iso: string, month: 'short' | 'long'): string {
  const part = (options: Intl.DateTimeFormatOptions): string => t.date(iso, { timeZone: 'UTC', ...options })
  return t('date.pattern', { day: part({ day: 'numeric' }), month: part({ month }), year: part({ year: 'numeric' }) })
}
