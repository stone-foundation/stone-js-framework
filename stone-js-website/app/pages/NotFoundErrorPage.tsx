import { JSX } from 'react'
import { SeoService } from '../services/SeoService'
import type { II18n } from '@stone-js/i18n'
import { NotFoundView } from '../views/errors/NotFoundView'
import { ErrorPage, HeadContext, IErrorPage, ReactIncomingEvent } from '@stone-js/use-react'

/**
 * What the application shows when a route does not exist, or when a page throws `RouteNotFoundError` (an unknown docs page
 * or article): the same view as `/404`, in the site's layout, instead of the framework's plain error page.
 */
@ErrorPage({ error: 'RouteNotFoundError', layout: 'site' })
export class NotFoundErrorPage implements IErrorPage<ReactIncomingEvent> {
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
