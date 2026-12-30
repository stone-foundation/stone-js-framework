import { JSX, useMemo, useState } from 'react'
import { useService } from '@stone-js/use-react'
import { useT } from '../../hooks/useT'
import { STARTER_FILTERS } from '../../data/starters'
import type { Starter, StarterSelection } from '../../contracts/data/starters'
import { SectionHero } from '../../components/ui/SectionHero'
import { FilterBar, SegmentedControl } from '../../components/starters/Filters'
import { CardGrid, Callout, ResultCount } from '../../components/starters/Layout'
import { StarterCard } from '../../components/starters/StarterCard'
import { CommandLine } from '../../components/starters/CommandLine'
import { ExternalLink, LinkButton } from '../../components/starters/CardLinks'
import { StarterAbout } from './StarterAbout'
import { StarterBadges } from './StarterBadges'
import { StarterCopyButton } from './StarterCopyButton'
import { useStarterCopy } from '../../hooks/useStarterCopy'
import type { StartersService } from '../../services/StartersService'

export interface StartersViewProps {
  starters: Starter[]
  /** Where a third party adds its own starter. */
  contributeUrl: string
}

const EVERYTHING: StarterSelection = { scope: 'all', target: 'all', paradigm: 'all' }

/**
 * The starters catalogue: filters over a grid of cards, and a dialog that tells more about one of them.
 * The filters and the open dialog are the view's state; the starters arrive as props.
 */
export function StartersView ({ starters, contributeUrl }: StartersViewProps): JSX.Element {
  const t = useT('starters')
  const catalogue = useService<StartersService>('starters')
  const copyOf = useStarterCopy()
  const [selection, setSelection] = useState<StarterSelection>(EVERYTHING)
  const [about, setAbout] = useState<Starter | null>(null)

  const list = useMemo(() => catalogue.filter(starters, selection), [catalogue, starters, selection])
  const choose = <K extends keyof StarterSelection>(filter: K) => (id: StarterSelection[K]): void => setSelection((current) => ({ ...current, [filter]: id }))
  const options = <K extends keyof StarterSelection>(filter: K): Array<{ id: StarterSelection[K], label: string }> =>
    STARTER_FILTERS[filter].map((id) => ({ id, label: t(`${filter}.${id}`) }))

  return (
    <div className='wrap st-wrap'>
      <SectionHero eyebrow={t('hero.eyebrow')} title={t('hero.title')} lede={t('hero.lede')} />

      <FilterBar label={t('filters.label')}>
        <SegmentedControl options={options('scope')} value={selection.scope} onChange={choose('scope')} />
        <SegmentedControl options={options('target')} value={selection.target} onChange={choose('target')} />
        <SegmentedControl options={options('paradigm')} value={selection.paradigm} onChange={choose('paradigm')} />
      </FilterBar>

      <ResultCount>{t('count', { count: list.length })}</ResultCount>
      <CardGrid>
        {list.map((starter) => {
          const copy = copyOf(starter)
          return (
            <StarterCard
              key={starter.id}
              badges={<StarterBadges starter={starter} />}
              title={copy.title}
              description={copy.description}
              command={<CommandLine command={starter.command}><StarterCopyButton command={starter.command} /></CommandLine>}
              actions={(
                <>
                  <LinkButton onClick={() => setAbout(starter)}>{t('card.about')}</LinkButton>
                  <ExternalLink href={starter.repo}>{t('card.source')}</ExternalLink>
                </>
              )}
            />
          )
        })}
      </CardGrid>

      <Callout title={t('contribute.title')} cta={{ label: t('contribute.cta'), href: contributeUrl }}>{t('contribute.body')}</Callout>

      {about !== null && <StarterAbout starter={about} onClose={() => setAbout(null)} />}
    </div>
  )
}
