import { JSX, useState } from 'react'
import { useT } from '../../hooks/useT'
import { STACK_FILES, STACK_ROOT } from '../../data/landing/stack'
import { CodeCard } from '../../components/landing/CodeCard'
import { Container, Layer, Section } from '../../components/landing/Section'
import { Eyebrow, Lead, SectionTitle } from '../../components/landing/SectionText'
import { IntroWithScene } from '../../components/landing/IntroWithScene'
import { IsoGrid } from '../../components/landing/IsoGrid'
import { MarkedText } from '../../components/landing/MarkedText'
import { SharedSchemaScene } from '../../components/landing/SharedSchemaScene'
import { TickList } from '../../components/landing/TickList'

/**
 * 02 One stack: for developers, code first. One schema, a screen and a server, and the four files that share it.
 * The words come from the `landing-stack` catalog; the listings are text files under `app/data/snippets/landing`.
 */
export function StackView (): JSX.Element {
  const t = useT('landing-stack')
  const [active, setActive] = useState('schema')
  const current = STACK_FILES.find((file) => file.key === active) ?? STACK_FILES[0]

  return (
    <Section id='stack' tone='lt' layered pad={[112, 112]}>
      <Layer decorative={false} style={{ inset: '0', background: 'radial-gradient(40% 36% at 74% 24%, rgba(255,107,43,.17), transparent 72%)' }} />
      <IsoGrid id='ig3' opacity='0.09' mask='radial-gradient(55% 40% at 72% 26%, #000, transparent 80%)' />
      <Container relative>
        <IntroWithScene
          copy={(
            <>
              <Eyebrow index='02'>{t('eyebrow')}</Eyebrow>
              <SectionTitle gap={18} size={[26, 2.7, 40]}><MarkedText text={t('title')} /></SectionTitle>
              <Lead>{t('lead')}</Lead>
              <TickList gap='12px' items={t.items<{ title: string, text: string }>('points')} />
            </>
          )}
          scene={<SharedSchemaScene label={t('scene')} />}
        />
        <CodeCard
          tabsLabel={t('files.label')}
          root={STACK_ROOT}
          files={STACK_FILES.map((file) => ({ id: file.key, name: file.name, tag: t(`files.${file.key}.tag`) }))}
          active={active}
          onSelect={setActive}
          source={current.source}
          note={t(`files.${current.key}.note`)}
        />
      </Container>
    </Section>
  )
}
