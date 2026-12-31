import { CSSProperties, JSX } from 'react'
import { useT } from '../../hooks/useT'
import { choose } from '../../lib/stability'
import { useStability } from '../../hooks/useStability'
import type { ByStability } from '../../contracts/config/stability'
import { Accordion } from '../../components/landing/Accordion'
import { Eyebrow, Lead, SectionTitle } from '../../components/landing/SectionText'
import { Column, Container, Section } from '../../components/landing/Section'

/** An answer is one text, or one text per state of the API when what it says depends on the release that is out. */
interface Faq { q: string, a: string | ByStability }

/** The answers sit in the wider column, ruled underneath. */
const ANSWERS: CSSProperties = { flex: '2 1 560px', minWidth: '0', borderBottom: '1px solid var(--trait)' }

/** Questions: what people ask first, one answer open at a time. */
export function FaqView (): JSX.Element {
  const t = useT('landing-faq')
  const stability = useStability()
  const items = t.items<Faq>('items').map((item) => ({ question: item.q, answer: choose(item.a, stability) }))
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
