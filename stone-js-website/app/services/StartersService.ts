import { Service, IBlueprint } from '@stone-js/core'
import { STARTERS } from '../data/starters'
import type { Starter, StarterFact, StarterSelection } from '../contracts/data/starters'
import type { SiteSettings } from '../contracts/config/site'

/** The starters catalogue: what exists, where each one lives, and which ones a selection keeps. */
@Service({ alias: 'starters' })
export class StartersService {
  private readonly github: string

  constructor ({ blueprint }: { blueprint: IBlueprint }) {
    this.github = (blueprint.get('app.site') as SiteSettings).social.github
  }

  /** Every starter, in reading order, with its source resolved to a URL. */
  all (): Starter[] {
    return STARTERS.map((fact) => this.resolve(fact))
  }

  /** One starter by id, `undefined` when there is none. */
  find (id: string): Starter | undefined {
    const fact = STARTERS.find((s) => s.id === id)
    return fact === undefined ? undefined : this.resolve(fact)
  }

  /** The starters a selection keeps. */
  filter (starters: Starter[], selection: StarterSelection): Starter[] {
    const { scope, target, paradigm } = selection
    return starters.filter((s) =>
      (scope === 'all' || (scope === 'official' ? s.official : !s.official)) &&
      (target === 'all' || s.target === target) &&
      (paradigm === 'all' || s.paradigm === paradigm)
    )
  }

  /** Where a third party adds its own starter: the registry's repository. */
  contributeUrl (): string {
    return `${this.github}/stone-js-starters`
  }

  private resolve ({ source, ...fact }: StarterFact): Starter {
    return { ...fact, repo: /^https?:\/\//.test(source) ? source : `${this.github}/${source}` }
  }
}
