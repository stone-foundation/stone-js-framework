import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import { FINALE_STEPS, FinaleStep, MOTES, SPARKS } from '../../data/landing/finale'
import { LANDING_LINKS } from '../../data/landing/links'
import { CREATE_COMMAND } from '../../data/landing/starters'
import { MarkedText } from '../../components/landing/MarkedText'
import { ActionRow, Button } from '../../components/landing/Button'
import { CommandChip } from '../../components/landing/CommandChip'
import { DoorwayScene } from '../../components/landing/DoorwayScene'
import { Eyebrow, Kicker, Statement } from '../../components/landing/SectionText'
import { IconCard, IconCardRow } from '../../components/landing/IconCard'
import { DocumentIcon, GlobeIcon, HeartIcon, IconProps, ShieldIcon } from '../../components/landing/LineIcons'
import { Motes } from '../../components/landing/Motes'
import { Container, Layer, Section } from '../../components/landing/Section'

const STEP_ICONS: Record<FinaleStep, (props: IconProps) => JSX.Element> = {
  write: DocumentIcon,
  run: GlobeIcon,
  verify: ShieldIcon,
  free: HeartIcon
}

/** Start here: the closing line, four promises, the first command, and the doorway. */
export function FinaleView (): JSX.Element {
  const t = useT('landing-finale')
  return (
    <Section tone='dk' pad={[150, 0]} layered align='center'>
      <Motes motes={MOTES} />
      <Layer decorative={false} style={{ left: '0', right: '0', bottom: '0', height: '70%', background: 'radial-gradient(50% 100% at 50% 100%, rgba(255,107,43,.22), transparent 70%)' }} />
      <Container width={1100} relative>
        <Eyebrow>{t('eyebrow')}</Eyebrow>
        <Statement as='p' size={[30, 4, 56]} leading={1.1} gap={26}>
          <MarkedText text={t('statement')} />
        </Statement>
        <IconCardRow kind='steps'>
          {FINALE_STEPS.map((step) => {
            const Icon = STEP_ICONS[step]
            return (
              <IconCard key={step} kind='step' icon={<Icon size={22} />} title={t(`steps.${step}.title`)}>
                {t(`steps.${step}.text`)}
              </IconCard>
            )
          })}
        </IconCardRow>
        <div className='cta'>
          <Kicker style={{ margin: '0' }}>{t('cta.kicker')}</Kicker>
          <CommandChip command={CREATE_COMMAND} size='feature' />
          <ActionRow gap={28} justify='center'>
            <Button variant='primary' href={LANDING_LINKS.install}>{t('cta.start')}</Button>
            {' '}
            <Button variant='ghost' href={LANDING_LINKS.docs}>{t('cta.docs')}</Button>
          </ActionRow>
        </div>
      </Container>
      <DoorwayScene sparks={SPARKS} />
    </Section>
  )
}
