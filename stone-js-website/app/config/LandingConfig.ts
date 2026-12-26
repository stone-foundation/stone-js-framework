import { Configuration, IBlueprint } from '@stone-js/core'

/**
 * The landing page's switches.
 *
 * Published on the Blueprint under `app.landing`, read with `useConfig()` in a view. A switch is a fact about the
 * site, not a word of copy and not a constant in a component: flipping it is a one-line change here.
 */
@Configuration()
export class LandingConfig {
  configure (blueprint: IBlueprint): void {
    /**
     * The announcement bar above the header ("Stone.js 1.0 is out.").
     *
     * Keep this `false` until the 1.0 GA has shipped: the bar says 1.0 is out, so it must not appear before it is. The day
     * it ships, flip it to `true`, and nothing else changes.
     */
    blueprint.set('app.landing.announcement', true)
  }
}

