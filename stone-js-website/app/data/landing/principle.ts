import { listing } from './listing'
import superposition from '../snippets/landing/principle.sup.txt?raw'
import observation from '../snippets/landing/principle.obs.txt?raw'
import entanglement from '../snippets/landing/principle.ent.txt?raw'
import uncertainty from '../snippets/landing/principle.unc.txt?raw'

/**
 * The four laws, in the order of the tabs, with the code that proves each one. What a law says (its name, its argument,
 * the caption under its snippet) is copy, in the `landing-principle` catalog, keyed by `id`.
 */
export type LawId = 'sup' | 'obs' | 'ent' | 'unc'

export interface Law {
  id: LawId
  /** Index shown in the tab, "01" to "04". */
  n: string
  /** The figure that illustrates it. */
  figure: 'superposition' | 'observation' | 'entanglement' | 'uncertainty'
  /** The snippet, as written. */
  source: string
  /** How tight the snippet's lines are set, when it is not the default. */
  lineHeight?: string
}

export const LAWS: readonly Law[] = [
  { id: 'sup', n: '01', figure: 'superposition', source: listing(superposition) },
  { id: 'obs', n: '02', figure: 'observation', source: listing(observation), lineHeight: '2.1' },
  { id: 'ent', n: '03', figure: 'entanglement', source: listing(entanglement) },
  { id: 'unc', n: '04', figure: 'uncertainty', source: listing(uncertainty) }
]

/** The DOM ids that link the tabs to their panel. */
export const LAW_PANEL_ID = 'law-panel'
export const LAW_TAB_PREFIX = 'law-tab-'
