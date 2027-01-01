import { JSX, useState } from 'react'
import { useT } from '../../hooks/useT'
import { compose, CORE_ADAPTERS, CORE_MODULES, DEFAULT_ADAPTERS, DEFAULT_MODULES, KERNEL_PARTS, toggle } from '../../data/landing/core'
import { ColumnHeading } from '../../components/landing/ColumnHeading'
import { Composer, ComposerReadout, ToggleGroup } from '../../components/landing/Composer'
import { Column, Container, Layer, Section } from '../../components/landing/Section'
import { Lead, SectionTitle } from '../../components/landing/SectionText'
import { IsoGrid } from '../../components/landing/IsoGrid'
import { KernelChips } from '../../components/landing/KernelChips'
import { MarkedText } from '../../components/landing/MarkedText'
import { NumberedEyebrow } from '../../components/landing/NumberedEyebrow'
import { TickList } from '../../components/landing/TickList'

/**
 * 03 A small core: pick an adapter (required), add what you use. The composer writes the app that choice makes, the
 * decorators it needs and the packages to install. The rules are in `data/landing/core`, the words in the `landing-core` catalog.
 */
export function CoreView (): JSX.Element {
  const t = useT('landing-core')
  const [adapterKeys, setAdapterKeys] = useState<readonly string[]>(DEFAULT_ADAPTERS)
  const [moduleKeys, setModuleKeys] = useState<readonly string[]>(DEFAULT_MODULES)
  const composition = compose(adapterKeys, moduleKeys)
  const { shape, adapterCount, moduleCount, routed } = composition

  const summary = adapterCount === 0
    ? t('composer.count.none')
    : moduleCount > 0
      ? t(routed ? 'composer.count.routedWithModules' : 'composer.count.withModules', { adapters: t('composer.count.adapters', { count: adapterCount }), modules: t('composer.count.modules', { count: moduleCount }) })
      : t(routed ? 'composer.count.routedAdaptersOnly' : 'composer.count.adaptersOnly', { adapters: t('composer.count.adapters', { count: adapterCount }) })

  return (
    <Section id='core' tone='dk' layered pad={120}>
      <Layer decorative={false} style={{ left: '-10%', bottom: '12%', width: '70%', height: '70%', background: 'radial-gradient(closest-side, rgba(255,107,43,.14), transparent)' }} />
      <IsoGrid id='ig4' opacity='0.11' mask='radial-gradient(40% 90% at 86% 48%, #000, transparent 80%)' />
      <Container relative gap='56px 64px' align='center'>
        <Column basis={480} grow={1.05}>
          <NumberedEyebrow number='03'>{t('eyebrow')}</NumberedEyebrow>
          <SectionTitle gap={18} size={[28, 3.3, 46]}><MarkedText text={t('title')} /></SectionTitle>
          <Lead>{t('lead')}</Lead>
          <KernelChips chips={KERNEL_PARTS} />
          <TickList gap='14px' items={t.items<{ title: string, text: string }>('points')} />
        </Column>
        <Column basis={460}>
          <Composer>
            <ColumnHeading mark={t('composer.adapters.mark')}>{t('composer.adapters.hint')}</ColumnHeading>
            <ToggleGroup label={t('composer.adapters.label')} toggles={CORE_ADAPTERS.map((a) => ({ id: a.key, label: a.key }))} pressed={adapterKeys} onToggle={(id) => { setAdapterKeys((keys) => toggle(keys, id)) }} />
            <ColumnHeading mark={t('composer.modules.mark')} top='22px'>{t('composer.modules.hint')}</ColumnHeading>
            <ToggleGroup label={t('composer.modules.label')} toggles={CORE_MODULES.map((m) => ({ id: m.key, label: m.key }))} pressed={moduleKeys} onToggle={(id) => { setModuleKeys((keys) => toggle(keys, id)) }} />
            <ComposerReadout
              state={shape === 'none' ? t('composer.state.none') : t('composer.state.shape', { shape: t(`composer.shape.${shape}`) })}
              lines={composition.lines.map((line) => line.kind === 'note'
                ? { text: t('composer.noAdapter'), tone: 'ember' }
                : { text: line.text, tone: line.kind === 'decorator' ? 'ember' : 'plain' })}
              command={composition.packages.length === 0 ? t('composer.nothingToInstall') : `npm i ${composition.packages.join(' ')}`}
              summary={summary}
            />
          </Composer>
        </Column>
      </Container>
    </Section>
  )
}
