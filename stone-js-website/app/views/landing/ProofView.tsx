import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import { choose } from '../../lib/stability'
import { useStability } from '../../hooks/useStability'
import type { ByStability } from '../../contracts/config/stability'
import { LANDING_LINKS } from '../../data/landing/links'
import { STATS } from '../../data/landing/proof'
import { ActionRow, Button } from '../../components/landing/Button'
import { SplitHeader } from '../../components/landing/Headers'
import { Eyebrow, Lead, SectionTitle } from '../../components/landing/SectionText'
import { Container, Layer, Section } from '../../components/landing/Section'
import { PillarRow, StatStrip } from '../../components/landing/Stats'

/** A pillar says one thing, or one thing per state of the API when it speaks about stability. */
interface Pillar { kicker: string, title: string | ByStability, text: string | ByStability }

/** Trust: figures and promises that can be checked. */
export function ProofView (): JSX.Element {
  const t = useT('landing-proof')
  const stability = useStability()
  const stats = STATS.map((stat) => ({
    id: stat.id,
    value: stat.format === 'percent' ? t.percent(stat.value) : t.number(stat.value),
    label: t(`stats.${stat.id}`)
  }))
  const pillars = t.items<Pillar>('pillars').map((pillar, index) => ({ id: String(index), kicker: pillar.kicker, title: choose(pillar.title, stability), text: choose(pillar.text, stability) }))
  return (
    <Section id='proof' tone='dk' pad={[104, 96]} layered>
      <Layer style={{ inset: '0', background: 'radial-gradient(50% 42% at 85% 45%, rgba(255,107,43,.12), transparent 70%)' }} />
      <Container relative>
        <SplitHeader gap='24px 64px' aside={<Lead style={{ flex: '1 1 340px', maxWidth: '440px', margin: '0' }}>{t('lead')}</Lead>}>
          <Eyebrow>{t('eyebrow')}</Eyebrow>
          <SectionTitle size={[28, 3.4, 46]} gap={14}>{t('title')}</SectionTitle>
        </SplitHeader>
        <StatStrip stats={stats} />
        <PillarRow items={pillars} />
        <ActionRow gap={28}>
          <Button variant='primary' href={LANDING_LINKS.discussions}>{t('actions.community')}</Button>
          <Button variant='ghost' href={LANDING_LINKS.discord}>{t('actions.discord')}</Button>
          <Button variant='ghost' href={LANDING_LINKS.roadmap}>{t('actions.roadmap')}</Button>
        </ActionRow>
      </Container>
    </Section>
  )
}
