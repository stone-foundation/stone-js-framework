import { APP_VERSION } from '../version'
import { stabilityOf } from '../lib/stability'
import { Configuration, IBlueprint } from '@stone-js/core'

/**
 * The site's identity: facts that do not change with the language (name, origin, where the community lives).
 * Words about the site (its tagline, its description) are copy, so they live in the `seo` catalog.
 *
 * Published on the Blueprint under `app.site`, read with `useConfig()` in a view or injected as `blueprint`
 * in a service or a page.
 */
@Configuration()
export class SiteConfig {
  configure (blueprint: IBlueprint): void {
    blueprint.set('app.site', {
      name: 'Stone.js',
      /** Canonical origin (see public/CNAME): the base of every absolute share, OG and RSS URL. */
      url: 'https://stonejs.dev',
      social: {
        github: 'https://github.com/stone-foundation',
        discord: 'https://discord.gg/3g93ppqMGH',
        manifesto: 'https://evens-stone.github.io/continuum-manifesto/manifesto'
      },
      /** The brand card shipped when a page declares none of its own. */
      ogImage: { path: '/og/default.jpg', width: 1200, height: 630 }
    })
    /** The published `@stone-js/*` version, synced from `@stone-js/core` at build (see scripts/sync-version.mjs). */
    blueprint.set('app.version', APP_VERSION)
    /** Where the API stands at that version (`unfrozen`, `frozen`, `stable`): the one fact every sentence about stability is chosen by. */
    blueprint.set('app.stability', stabilityOf(APP_VERSION))
  }
}

