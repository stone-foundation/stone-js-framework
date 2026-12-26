import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import { ERAS } from '../../data/landing/record'
import { GeologicalRecord } from '../../components/landing/GeologicalRecord'
import { MarkedText } from '../../components/landing/MarkedText'
import { Container, Section } from '../../components/landing/Section'
import { Eyebrow, Lead, SectionTitle } from '../../components/landing/SectionText'

/**
 * The geological record: a full-bleed cross-section of thirty years of execution contexts, one stratum per era, and a vein
 * of ember through all of them. The words come from the `landing-record` catalog. The record ends in a foot of the last
 * stratum's colour, which the obsidian section below is laid over: its rounded corners cut into copper, not into paper.
 */
export function RecordView (): JSX.Element {
  const t = useT('landing-record')
  return (
    <Section id='record' tone='lt' layered pad={[112, 0]}>
      <Container width={860} centered>
        <Eyebrow>{t('eyebrow')}</Eyebrow>
        <SectionTitle gap={18} size={[28, 3.3, 46]}><MarkedText text={t('title')} /></SectionTitle>
        <Lead style={{ margin: '22px auto 0', maxWidth: '660px' }}>{t('lead')}</Lead>
      </Container>
      <GeologicalRecord strata={ERAS.map((era) => ({ id: era.id, name: t(`eras.${era.id}.name`), note: t(`eras.${era.id}.note`), year: era.year }))} />
      <div className='rec-foot' aria-hidden='true' />
    </Section>
  )
}
