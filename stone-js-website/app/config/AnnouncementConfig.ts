import { Configuration, IBlueprint } from '@stone-js/core'

/**
 * The announcement bar, for the whole site.
 *
 * Published on the Blueprint under `app.announcement`, read with `useConfig()` in `AnnouncementView`, the one place that draws
 * it: the landing, the documentation and the other pages show the same bar. What it says is copy, the `announcement` keys of the
 * `chrome` catalog; this is only the facts about it.
 */
@Configuration()
export class AnnouncementConfig {
  configure (blueprint: IBlueprint): void {
    blueprint.set('app.announcement', {
      /**
       * Keep this `false` until the 1.0 GA has shipped: the bar says 1.0 is out, so it must not appear before it is. The day it
       * ships, flip it to `true`, and nothing else changes.
       */
      enabled: true,
      id: '1.0',
      href: '/blog'
    })
  }
}
