import { JSX, useState } from 'react'
import { useService } from '@stone-js/use-react'
import { useT } from '../../hooks/useT'
import { FINALE_STEPS, FinaleStep, MOTES, SPARKS } from '../../data/landing/finale'
import { LANDING_LINKS } from '../../data/landing/links'
import { CREATE_COMMAND } from '../../data/landing/starters'
import { MarkedText } from '../../components/landing/MarkedText'
import { ActionRow, Button } from '../../components/landing/Button'
import { CommandChip } from '../../components/landing/CommandChip'
import { DoorwayScene } from '../../components/landing/DoorwayScene'
import { Eyebrow, Kicker, Note, Statement, TextLink } from '../../components/landing/SectionText'
import { IconCard, IconCardRow } from '../../components/landing/IconCard'
import { DocumentIcon, GlobeIcon, HeartIcon, IconProps, ShieldIcon } from '../../components/landing/LineIcons'
import { Motes } from '../../components/landing/Motes'
import { Container, Layer, Section } from '../../components/landing/Section'
import { Tabs, tabDomId } from '../../components/landing/Tabs'
import { PromptView } from '../common/PromptView'
import type { PromptService } from '../../services/PromptService'

const STEP_ICONS: Record<FinaleStep, (props: IconProps) => JSX.Element> = {
  write: DocumentIcon,
  run: GlobeIcon,
  verify: ShieldIcon,
  free: HeartIcon
}

/** The two ways in: the command the visitor runs, or the prompt they give their assistant. */
type Door = 'yourself' | 'assistant'

/**
 * Start here: the closing line, four promises, the first command, and the doorway. When a prompt is allowed (see
 * `PromptService`: it waits for the release that provides what it relies on) the first command becomes one of two doors,
 * "Start yourself" and "Start with your assistant"; until then the card is the command alone.
 */
export function FinaleView (): JSX.Element {
  const t = useT('landing-finale')
  const prompts = useService<PromptService>('prompts')
  const [door, setDoor] = useState<Door>('yourself')
  const hasPrompt = prompts.choose('landing:finale') !== undefined
  const command = (
    <>
      <Kicker style={{ margin: '0' }}>{t('cta.kicker')}</Kicker>
      <CommandChip command={CREATE_COMMAND} size='feature' />
    </>
  )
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
          {hasPrompt
            ? (
              <>
                <Tabs
                  className='doors'
                  tabClassName='door'
                  label={t('doors.label')}
                  panelId='finale-door'
                  idPrefix='finale-door-'
                  active={door}
                  onSelect={(id) => setDoor(id as Door)}
                  tabs={[{ id: 'yourself', content: t('doors.yourself') }, { id: 'assistant', content: t('doors.assistant') }]}
                />
                <div id='finale-door' role='tabpanel' aria-labelledby={tabDomId('finale-door-', door)}>
                  <div hidden={door !== 'yourself'}>{command}</div>
                  <div className='door-prompt' hidden={door !== 'assistant'}>
                    <PromptView slot='landing:finale' />
                    <Note gap={18}><TextLink href={LANDING_LINKS.withAgent}>{t('doors.guide')}</TextLink></Note>
                  </div>
                </div>
              </>
              )
            : command}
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
