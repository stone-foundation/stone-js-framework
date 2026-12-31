import { Service } from '@stone-js/core'
import { ECOSYSTEM } from '../data/ecosystem'
import type { EcosystemModule, EcosystemTier } from '../contracts/data/ecosystem'

/** The ecosystem catalogue: the modules, grouped by their role in the architecture. */
@Service({ alias: 'ecosystem' })
export class EcosystemService {
  /** Every tier, in reading order. */
  tiers (): EcosystemTier[] {
    return ECOSYSTEM
  }

  /** The npm package name of a module. */
  packageName (module: EcosystemModule): string {
    return `@stone-js/${module.id}`
  }
}
