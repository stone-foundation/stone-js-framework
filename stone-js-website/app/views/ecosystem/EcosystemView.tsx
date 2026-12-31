import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import type { EcosystemTier } from '../../contracts/data/ecosystem'
import { MarketCard } from '../../components/ui/MarketCard'
import { MarketGroup } from '../../components/ui/MarketGroup'
import { SectionHero } from '../../components/ui/SectionHero'

export interface EcosystemViewProps {
  tiers: EcosystemTier[]
}

/**
 * The Modules page: the ecosystem catalogue, front and centre. Every adapter and extension is a product,
 * each linking to its documentation. The words come from the `ecosystem` catalog.
 */
export function EcosystemView ({ tiers }: EcosystemViewProps): JSX.Element {
  const t = useT('ecosystem')
  return (
    <div className='wrap eco-wrap'>
      <SectionHero eyebrow={t('hero.eyebrow')} title={t('hero.title')} lede={t('hero.lede')} />
      {tiers.map((tier) => (
        <MarketGroup key={tier.id} title={t(`tiers.${tier.id}.title`)} blurb={t(`tiers.${tier.id}.blurb`)}>
          {tier.modules.map((m) => (
            <MarketCard key={m.id} name={`@stone-js/${m.id}`} description={t(`modules.${m.id}`)} href={m.href} more={t('card.more')} />
          ))}
        </MarketGroup>
      ))}
    </div>
  )
}
