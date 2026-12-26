import { Configuration, IBlueprint } from '@stone-js/core'

/** Documentation search (Algolia DocSearch). The key is the search-only key, safe to ship to the client. */
@Configuration()
export class SearchConfig {
  configure (blueprint: IBlueprint): void {
    blueprint.set('app.search', { appId: 'B8ZTXIHIAP', apiKey: '65a6a180473de963344f97d15302da4d', indexName: 'stonejs' })
  }
}

