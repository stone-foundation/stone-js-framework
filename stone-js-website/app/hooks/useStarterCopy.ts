import { useCallback } from 'react'
import { useT } from './useT'
import type { Starter } from '../contracts/data/starters'

/** The words about one starter. */
export interface StarterCopy {
  title: string
  /** One line, shown collapsed on the card. */
  description: string
  /** The longer text of the About dialog. */
  about: string
}

/**
 * The words of a starter, from the `starters` catalog. A hand-written starter has its own entry (`items.<id>`); a starter
 * of the generated official matrix has its words composed from its tier, its kind and its paradigm (`matrix.*`).
 *
 * @returns A function that gives the copy of a starter.
 */
export function useStarterCopy (): (starter: Starter) => StarterCopy {
  const t = useT('starters')
  return useCallback((starter: Starter): StarterCopy => {
    const { matrix } = starter
    if (matrix === undefined) {
      return { title: t(`items.${starter.id}.title`), description: t(`items.${starter.id}.description`), about: t(`items.${starter.id}.about`) }
    }
    const paradigm = t(`matrix.paradigm.${starter.paradigm}`)
    const tier = { name: t(`matrix.tier.${matrix.tier}.name`), label: t(`matrix.tier.${matrix.tier}.label`) }
    const kind = { label: t(`matrix.kind.${matrix.kind}.label`), what: t(`matrix.kind.${matrix.kind}.what`) }
    return {
      title: t('matrix.title', { tier: tier.label, kind: kind.label, paradigm }),
      description: t('matrix.description', { tier: tier.name, what: kind.what, paradigm }),
      about: t('matrix.about', { tier: tier.name, kind: kind.label, paradigm, summary: t(`matrix.tier.${matrix.tier}.summary`) })
    }
  }, [t])
}
