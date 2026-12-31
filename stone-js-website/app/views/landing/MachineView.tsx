import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import { useRotation } from '../../hooks/useRotation'
import { CONTEXTS, DOMAIN_SOURCES, ROTATION_MS } from '../../data/landing/machine'
import { ActFormula } from '../../components/landing/ActFormula'
import { ColumnHeading } from '../../components/landing/ColumnHeading'
import { Container, Layer, Section } from '../../components/landing/Section'
import { Eyebrow, Lead, SectionTitle } from '../../components/landing/SectionText'
import { Highlight } from '../../components/landing/Highlight'
import { IsoGrid } from '../../components/landing/IsoGrid'
import { ContextTabs, DomainPane, MachineColumn, MachineFrame, ResolutionPane } from '../../components/landing/MachineParts'
import { MarkedText } from '../../components/landing/MarkedText'
import { ResolutionScene } from '../../components/landing/ResolutionScene'

/**
 * 01 Context: the act as a machine, with the real code per context.
 *
 * Domain x Context -> Resolution. The tabs pick the context; the domain listing and the resolution follow. The machine
 * turns by itself through the contexts until the visitor touches it. The words come from the `landing-machine` catalog.
 */
export function MachineView (): JSX.Element {
  const t = useT('landing-machine')
  const { index, select, handlers } = useRotation(CONTEXTS.length, ROTATION_MS)
  const context = CONTEXTS[index]
  const label = t(`contexts.${context.key}.label`)

  return (
    <Section id='context' tone='dk' layered border pad={[112, 104]}>
      <Layer decorative={false} style={{ inset: '0', background: 'radial-gradient(60% 40% at 50% 0%, rgba(255,107,43,.1), transparent 70%)' }} />
      <IsoGrid id='ig2' opacity='0.04' mask='radial-gradient(70% 50% at 50% 12%, #000, transparent 80%)' />
      <Container relative centered>
        <Eyebrow index='01'>{t('eyebrow')}</Eyebrow>
        <SectionTitle gap={18}><MarkedText text={t('title')} /></SectionTitle>
        <Lead style={{ margin: '22px auto 0', maxWidth: '660px' }}>{t('lead')}</Lead>
        <MachineFrame
          {...handlers}
          formula={<ActFormula application={t('terms.application')} domain={t('terms.domain')} context={t('terms.context')} resolution={t('resolution.term')} />}
          caption={(
            <>
              {t('caption.collapsed')}
              {' '}
              <Highlight>{label}</Highlight>
              {' '}
              {t('caption.note', { note: t(`contexts.${context.key}.note`) })}
            </>
          )}
        >
          <MachineColumn className='mc-dom' flex='1.6 1 520px' heading={<ColumnHeading mark={t('terms.domain')}>{t('domain.file', { file: context.file })}</ColumnHeading>}>
            <DomainPane
              windowLabel={t('domain.window')}
              source={DOMAIN_SOURCES[context.kind]}
              contextLabel={t('terms.context')}
              addLabel={t('domain.adds')}
              command={`npm i ${context.pkg}`}
            />
          </MachineColumn>
          <MachineColumn className='mc-ctx' flex='0 0 180px' centered heading={<ColumnHeading mark='×'>{t('terms.context')}</ColumnHeading>}>
            <ContextTabs
              label={t('tabs.label')}
              tabs={CONTEXTS.map((c) => ({ id: c.key, label: t(`contexts.${c.key}.label`) }))}
              active={context.key}
              onSelect={(id) => { select(CONTEXTS.findIndex((c) => c.key === id)) }}
            />
          </MachineColumn>
          <MachineColumn className='mc-res' flex='1 1 280px' heading={<ColumnHeading mark='→'>{t('resolution.heading', { title: t(`contexts.${context.key}.title`) })}</ColumnHeading>}>
            <ResolutionPane>
              <ResolutionScene key={context.key} kind={context.key} label={t(`contexts.${context.key}.scene`)} />
            </ResolutionPane>
          </MachineColumn>
        </MachineFrame>
      </Container>
    </Section>
  )
}
