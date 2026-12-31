import { useConfig } from '@stone-js/use-react'
import type { Stability } from '../contracts/config/stability'

/**
 * Where the public API stands (`unfrozen`, `frozen` or `stable`), as the site was built: the Blueprint's `app.stability`
 * (`SiteConfig`), worked out from the version published on npm. A view that speaks about stability asks this and picks its
 * words by the answer, so a sentence cannot claim more than the release that is out.
 *
 * @returns The state of the API; `unfrozen`, the most cautious, when the Blueprint holds nothing.
 */
export function useStability (): Stability {
  return useConfig().get<Stability>('app.stability', 'unfrozen')
}
