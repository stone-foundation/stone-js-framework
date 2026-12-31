import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import { LANDING_LINKS } from '../../data/landing/links'
import { NOOWOW_ADDRESS, PRODUCTION_SURFACES } from '../../data/landing/production'
import { MarkedText } from '../../components/landing/MarkedText'
import { ActionRow, Button } from '../../components/landing/Button'
import { Kicker, Lead, MonoLabel, SectionTitle } from '../../components/landing/SectionText'
import { SurfaceIcon } from '../../components/landing/LineIcons'
import { Container, Section } from '../../components/landing/Section'
import { IconTile, Showcase } from '../../components/landing/Showcase'

/** In production: the product that runs entirely on Stone.js, and what it is made of. */
export function ProductionView (): JSX.Element {
  const t = useT('landing-production')
  return (
    <Section id='production' tone='lt' pad={[112, 112]}>
      <Container>
        <Showcase
          main={
            <>
              <Kicker>{t('kicker')}</Kicker>
              <SectionTitle size={[26, 2.5, 36]} gap={16}><MarkedText text={t('title')} /></SectionTitle>
              <Lead style={{ maxWidth: '500px' }}>{t('lead')}</Lead>
              <ActionRow gap={30} alignItems='center' between='14px 20px'>
                <Button variant='primary' href={LANDING_LINKS.noowow} external>{t('action')}</Button>
                {' '}
                <MonoLabel>{NOOWOW_ADDRESS}</MonoLabel>
              </ActionRow>
            </>
          }
          aside={
            <>
              {PRODUCTION_SURFACES.map((surface) => (
                <IconTile
                  key={surface}
                  icon={<SurfaceIcon kind={surface} />}
                  title={t(`surfaces.${surface}.title`)}
                  text={t(`surfaces.${surface}.text`)}
                />
              ))}
            </>
          }
        />
      </Container>
    </Section>
  )
}
