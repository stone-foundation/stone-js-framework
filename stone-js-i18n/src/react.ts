import { useMemo } from 'react'
import { useService } from '@stone-js/use-react-core'
import type { II18n, Translator } from './declarations'

/**
 * Take the translator of the current render, bound to the namespaces a view reads from.
 *
 * The service comes from the container of the render in progress, not from a module-level instance:
 * on the server every request renders against its own container (and its own locale), and in the
 * browser the instance follows the navigation. Namespaces are optional, exactly as in
 * {@link II18n.forNamespace}: one, a list tried in order, or none for the default namespace.
 *
 * ```tsx
 * const t = useT('landing')
 * return <h1>{t('hero.title')}</h1>
 * ```
 *
 * The translator is derived once per `(service, namespaces, locale)`, so a view that re-renders does
 * not allocate a new one, and a locale change gives the view a translator for the new locale.
 *
 * Lives in its own entry point (`@stone-js/i18n/react`) so the runtime package never loads React.
 *
 * @param namespaces - A namespace, a list of namespaces, or nothing for the default namespace.
 * @returns A callable translator bound to the namespaces.
 */
export function useT (namespaces?: string | string[]): Translator {
  const i18n = useService<II18n>('i18n')
  const key = Array.isArray(namespaces) ? namespaces.join('|') : (namespaces ?? '')
  const locale = i18n.locale

  // `namespaces` is read through `key`: a new array with the same content is the same binding.
  return useMemo(() => i18n.forNamespace(namespaces), [i18n, key, locale])
}
