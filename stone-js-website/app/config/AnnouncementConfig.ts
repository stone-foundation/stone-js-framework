import { APP_VERSION } from '../version'
import { stabilityOf } from '../lib/stability'
import { Configuration, IBlueprint } from '@stone-js/core'

/** Where the news of the freeze leads: the written list of what changed from 0.8, on GitHub. */
const MIGRATION_GUIDE = 'https://github.com/stone-foundation/stone-js-framework/blob/main/MIGRATION-0.9.md'

/**
 * The announcement bar, for the whole site.
 *
 * Published on the Blueprint under `app.announcement`, read with `useConfig()` in `AnnouncementView`, the one place that draws
 * it: the landing, the documentation and the other pages show the same bar. What it says is copy, the `announcement` keys of the
 * `chrome` catalog; this is only the facts about it.
 *
 * It follows the release that is out (the version the site was built against), so it never says more than is true: nothing
 * before 0.9.0, "the API is frozen" from 0.9.0 until 1.0.0, "1.0 is out" from 1.0.0. Nothing is flipped by hand.
 */
@Configuration()
export class AnnouncementConfig {
  configure (blueprint: IBlueprint): void {
    const stability = stabilityOf(APP_VERSION)
    blueprint.set('app.announcement', {
      enabled: stability !== 'unfrozen',
      /** One id per announcement: a visitor who dismissed the freeze still sees the news of 1.0. */
      id: stability === 'stable' ? '1.0' : '0.9',
      href: stability === 'stable' ? '/blog' : MIGRATION_GUIDE,
      stability
    })
  }
}
