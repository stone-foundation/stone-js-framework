import { Fragment, JSX } from 'react'
import { useT } from '../../hooks/useT'
import { LANDING_LINKS } from '../../data/landing/links'
import { MANIFESTO_ORBITS, Term, TERMS } from '../../data/landing/manifesto'
import { MarkedText } from '../../components/landing/MarkedText'
import { ActionRow, Button } from '../../components/landing/Button'
import { Eyebrow, Formula, Remark, Statement } from '../../components/landing/SectionText'
import { IconCard, IconCardRow, Operator } from '../../components/landing/IconCard'
import { CubeIcon, DomeIcon, IconProps, OrbitIcon } from '../../components/landing/LineIcons'
import { OrbitBackdrop } from '../../components/landing/OrbitBackdrop'
import { Container, Layer, Section } from '../../components/landing/Section'

const TERM_ICONS: Record<Term['id'], (props: IconProps) => JSX.Element> = {
  domain: CubeIcon,
  context: OrbitIcon,
  resolution: DomeIcon
}

/** The idea behind it: an application is an act, the product of a domain and a context. */
export function ManifestoView (): JSX.Element {
  const t = useT('landing-manifesto')
  return (
    <Section id='manifesto' tone='dk' pad={[128, 112]} layered>
      <Layer style={{ inset: '0', background: 'radial-gradient(55% 40% at 12% 55%, rgba(255,107,43,.16), transparent 70%), radial-gradient(40% 60% at 90% 20%, rgba(216,148,104,.10), transparent 70%)' }} />
      <OrbitBackdrop orbits={MANIFESTO_ORBITS} />
      <Container relative>
        <Eyebrow>{t('eyebrow')}</Eyebrow>
        <Statement as='blockquote' size={[34, 5.6, 80]} leading={1.04} gap={28}>
          <MarkedText text={t('quote')} />
        </Statement>
        <Formula
          application={t('formula.application')}
          domain={t('formula.domain')}
          context={t('formula.context')}
          resolution={t('formula.resolution')}
        />
        <IconCardRow kind='equation' gap={28}>
          {TERMS.map((term) => {
            const Icon = TERM_ICONS[term.id]
            return (
              <Fragment key={term.id}>
                <IconCard
                  kind='term'
                  hot={term.hot}
                  icon={<Icon size={28} />}
                  kicker={t(`terms.${term.id}.kicker`)}
                  title={t(`terms.${term.id}.title`)}
                >
                  {t(`terms.${term.id}.text`)}
                </IconCard>
                {term.operator !== undefined && <Operator>{term.operator}</Operator>}
              </Fragment>
            )
          })}
        </IconCardRow>
        <ActionRow gap={48} alignItems='center' between='18px 32px'>
          <Button variant='ghost' href={LANDING_LINKS.manifesto}>{t('action')}</Button>
          <Remark width={520}>{t('aside')}</Remark>
        </ActionRow>
      </Container>
    </Section>
  )
}
