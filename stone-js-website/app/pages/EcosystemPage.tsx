import { JSX } from 'react'
import { SeoService } from '../services/SeoService'
import type { II18n } from '@stone-js/i18n'
import { EcosystemService } from '../services/EcosystemService'
import { EcosystemView } from '../views/ecosystem/EcosystemView'
import type { EcosystemTier } from '../contracts/data/ecosystem'
import { HeadContext, IPage, Page, PageRenderContext, ReactIncomingEvent } from '@stone-js/use-react'

/**
 * `/ecosystem`: the module catalogue. A page does three things and no more: it loads what its view needs,
 * describes its head, and renders its view.
 */
@Page('/ecosystem', { layout: 'site' })
export class EcosystemPage implements IPage<ReactIncomingEvent> {
  private readonly ecosystem: EcosystemService
  private readonly seo: SeoService
  private readonly i18n: II18n

  constructor ({ ecosystem, seo, i18n }: { ecosystem: EcosystemService, seo: SeoService, i18n: II18n }) {
    this.i18n = i18n
    this.ecosystem = ecosystem
    this.seo = seo
  }

  handle (): EcosystemTier[] {
    return this.ecosystem.tiers()
  }

  head (): HeadContext {
    const t = this.i18n.forNamespace('ecosystem')
    return this.seo.head({ title: t('meta.title'), description: t('meta.description'), path: '/ecosystem' })
  }

  render ({ data }: PageRenderContext<EcosystemTier[]>): JSX.Element {
    return <EcosystemView tiers={data ?? []} />
  }
}
