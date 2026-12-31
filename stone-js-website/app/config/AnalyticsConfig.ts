import { Configuration, IBlueprint } from '@stone-js/core'

/** Page-view analytics. The measurement id is public by nature, so it ships with the page. */
@Configuration()
export class AnalyticsConfig {
  configure (blueprint: IBlueprint): void {
    blueprint.set('app.analytics', { ga: 'G-F368Y4JRZR' })
  }
}

