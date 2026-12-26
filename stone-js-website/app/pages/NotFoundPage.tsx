import { JSX } from 'react'
import { SeoService } from '../services/SeoService'
import type { II18n } from '@stone-js/i18n'
import { NotFoundView } from '../views/errors/NotFoundView'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'

/**
 * `/404`: the page an unknown address shows on a static host. The build turns its output into `404.html`
 * (`scripts/build-404.mjs`), which is the file GitHub Pages serves, with a 404 status, for any path it does not have.
 * Inside the application, the same view answers a route that does not exist (`NotFoundErrorPage`).
 */
@Page('/404', { layout: 'site' })
export class NotFoundPage implements IPage<ReactIncomingEvent> {
  private readonly seo: SeoService
  private readonly i18n: II18n

  constructor ({ seo, i18n }: { seo: SeoService, i18n: II18n }) {
    this.i18n = i18n
    this.seo = seo
  }

  head (): HeadContext {
    const t = this.i18n.forNamespace('errors')
    return this.seo.head({
      title: t('notFound.meta.title'),
      description: t('notFound.meta.description'),
      metas: [{ name: 'robots', content: 'noindex' }]
    })
  }

  render (): JSX.Element {
    return <NotFoundView />
  }
}
