import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import { PARADIGM_PAIRS, PARADIGM_SOURCES } from '../../data/landing/paradigms'
import { MarkedText } from '../../components/landing/MarkedText'
import { CodeCompare } from '../../components/landing/CodeCompare'
import { Eyebrow, Lead, SectionTitle } from '../../components/landing/SectionText'
import { PairList } from '../../components/landing/PairList'
import { Column, Container, Layer, Section } from '../../components/landing/Section'

const PAIRS = PARADIGM_PAIRS.map((pair) => ({ left: pair.declarative, right: pair.imperative }))

/** Two paradigms, one state: decorators or `define*`, side by side. */
export function ParadigmsView (): JSX.Element {
  const t = useT('landing-paradigms')
  return (
    <Section id='paradigms' tone='dk' pad={[112, 112]} layered>
      <Layer decorative={false} style={{ right: '-10%', top: '10%', width: '60%', height: '80%', background: 'radial-gradient(closest-side, rgba(255,107,43,.1), transparent)' }} />
      <Container relative gap='48px 64px' align='center'>
        <Column basis={420} grow={0}>
          <Eyebrow mark='ψ'>{t('eyebrow')}</Eyebrow>
          <SectionTitle size={[28, 3.1, 44]} gap={18}><MarkedText text={t('title')} /></SectionTitle>
          <Lead>{t('lead')}</Lead>
          <PairList pairs={PAIRS} />
        </Column>
        <CodeCompare
          left={{ label: t('compare.declarative'), source: PARADIGM_SOURCES.declarative }}
          right={{ label: t('compare.imperative'), source: PARADIGM_SOURCES.imperative }}
          badge={t('compare.badge')}
          note={t('compare.note')}
        />
      </Container>
    </Section>
  )
}
