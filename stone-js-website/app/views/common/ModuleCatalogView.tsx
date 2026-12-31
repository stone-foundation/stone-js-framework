import { JSX } from 'react'
import { useService } from '@stone-js/use-react'
import { useT } from '../../hooks/useT'
import { slug } from '../../lib/slug'
import { Heading } from '../../components/content/Heading'
import { MarketCard } from '../../components/ui/MarketCard'
import { MarketGroup } from '../../components/ui/MarketGroup'
import type { EcosystemService } from '../../services/EcosystemService'

/**
 * The module catalogue inside a docs article: the same data and the same words as the Modules page, drawn with anchored
 * headings so the table of contents can list the tiers. Cards link to the module's own docs page.
 */
export function ModuleCatalogView (): JSX.Element {
  const t = useT('ecosystem')
  const ecosystem = useService<EcosystemService>('ecosystem')
  return (
    <>
      {ecosystem.tiers().map((tier) => {
        const title = t(`tiers.${tier.id}.title`)
        return (
          <MarketGroup key={tier.id} heading={<Heading level={2} id={slug(title)} label={title}>{title}</Heading>} blurb={t(`tiers.${tier.id}.blurb`)}>
            {tier.modules.map((m) => (
              <MarketCard key={m.id} name={ecosystem.packageName(m)} description={t(`modules.${m.id}`)} href={m.href} />
            ))}
          </MarketGroup>
        )
      })}
    </>
  )
}
