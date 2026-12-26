import { useMemo } from 'react'
import { useService } from '@stone-js/use-react'
import type { II18n, Translator } from '@stone-js/i18n'

/**
 * The translator of the page being rendered, bound to namespaces: the `i18n` service of the container, which the i18n
 * middleware has already moved to the visitor's locale, asked for its namespaces. The catalogs are loaded for that locale
 * before the page renders, so a key is always there on the server and in the browser.
 *
 * @param namespaces - The catalog namespace(s) to look keys up in: one, several (the first to hold the key wins), or none for
 *   the default namespace.
 * @returns The bound translator, callable: `t('hero.title')`.
 */
export function useT (namespaces?: string | string[]): Translator {
  const i18n = useService<II18n>('i18n')
  const key = Array.isArray(namespaces) ? namespaces.join('|') : (namespaces ?? '')
  const locale = i18n.locale
  return useMemo(() => i18n.forNamespace(namespaces), [i18n, key, locale])
}
