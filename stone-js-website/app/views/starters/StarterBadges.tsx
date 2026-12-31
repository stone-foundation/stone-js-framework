import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import { Badge, BadgeRow } from '../../components/starters/Badges'
import type { Starter } from '../../contracts/data/starters'

/** The badges of a starter: who made it, what it targets, which paradigm it teaches. */
export function StarterBadges ({ starter }: { starter: Starter }): JSX.Element {
  const t = useT('starters')
  return (
    <BadgeRow>
      <Badge tone={starter.official ? 'official' : 'community'}>{starter.official ? t('badge.official') : t('badge.community')}</Badge>
      <Badge>{t(`target.${starter.target}`)}</Badge>
      <Badge>{t(`paradigm.${starter.paradigm}`)}</Badge>
    </BadgeRow>
  )
}
