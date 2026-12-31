import { CSSProperties, JSX } from 'react'
import { useT } from '../../hooks/useT'
import { Accordion } from '../../components/landing/Accordion'
import { Eyebrow, Lead, SectionTitle } from '../../components/landing/SectionText'
import { Column, Container, Section } from '../../components/landing/Section'

interface Faq { q: string, a: string }

/** The answers sit in the wider column, ruled underneath. */
const ANSWERS: CSSProperties = { flex: '2 1 560px', minWidth: '0', borderBottom: '1px solid var(--trait)' }

/** Questions: what people ask first, one answer open at a time. */
export function FaqView (): JSX.Element {
  const t = useT('landing-faq')
  const items = t.items<Faq>('items').map((item) => ({ question: item.q, answer: item.a }))
  return (
    <Section tone='lt' pad={112} background='var(--fonte)'>
      <Container gap='40px 80px'>
        <Column basis={300}>
          <Eyebrow>{t('eyebrow')}</Eyebrow>
          <SectionTitle size={[30, 3.6, 48]}>{t('title')}</SectionTitle>
          <Lead>{t('lead')}</Lead>
        </Column>
        <Accordion idPrefix='faq' items={items} style={ANSWERS} />
      </Container>
    </Section>
  )
}
