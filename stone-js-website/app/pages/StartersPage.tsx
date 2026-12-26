import { JSX } from 'react'
import { SeoService } from '../services/SeoService'
import type { II18n } from '@stone-js/i18n'
import { StartersService } from '../services/StartersService'
import { StartersView, StartersViewProps } from '../views/starters/StartersView'
import { HeadContext, IPage, Page, PageRenderContext, ReactIncomingEvent } from '@stone-js/use-react'

/**
 * `/starters`: the starters catalogue. A page does three things and no more: it loads what its view needs,
 * describes its head, and renders its view.
 */
@Page('/starters', { layout: 'site' })
export class StartersPage implements IPage<ReactIncomingEvent> {
  private readonly starters: StartersService
  private readonly seo: SeoService
  private readonly i18n: II18n

  constructor ({ starters, seo, i18n }: { starters: StartersService, seo: SeoService, i18n: II18n }) {
    this.i18n = i18n
    this.starters = starters
    this.seo = seo
  }

  handle (): StartersViewProps {
    return { starters: this.starters.all(), contributeUrl: this.starters.contributeUrl() }
  }

  head (): HeadContext {
    const t = this.i18n.forNamespace('starters')
    return this.seo.head({ title: t('meta.title'), description: t('meta.description'), path: '/starters' })
  }

  render ({ data }: PageRenderContext<StartersViewProps>): JSX.Element {
    return <StartersView starters={data?.starters ?? []} contributeUrl={data?.contributeUrl ?? ''} />
  }
}
