import { JSX, useState } from 'react'
import { useT } from '../../hooks/useT'
import { LAW_PANEL_ID, LAW_TAB_PREFIX, LAWS } from '../../data/landing/principle'
import { BrickRow } from '../../components/landing/Brick'
import { CodeBlock } from '../../components/landing/CodeBlock'
import { IsoGrid } from '../../components/landing/IsoGrid'
import { LawFigure } from '../../components/landing/LawFigure'
import { LawNote, LawPanel } from '../../components/landing/LawPanel'
import { MarkedText } from '../../components/landing/MarkedText'
import { Container, Measure, Section } from '../../components/landing/Section'
import { Eyebrow, Lead, SectionTitle } from '../../components/landing/SectionText'
import { SnippetLabel } from '../../components/landing/PanelCopy'
import { SideTabs, SideTabsList, TabPanel } from '../../components/landing/SideTabs'
import { tabDomId } from '../../components/landing/Tabs'

/**
 * The principle: the four words, one at a time. Each tab is a law of the framework's physics and the code that proves it.
 * The words come from the `landing-principle` catalog; the snippets are text files under `app/data/snippets/landing`.
 */
export function PrincipleView (): JSX.Element {
  const t = useT('landing-principle')
  const [active, setActive] = useState(LAWS[0].id)
  const law = LAWS.find((candidate) => candidate.id === active) ?? LAWS[0]

  return (
    <Section id='principle' tone='dk' layered pad={[112, 112]}>
      <IsoGrid id='ig5' opacity='0.05' mask='radial-gradient(70% 50% at 50% 10%, #000, transparent 80%)' />
      <Container relative>
        <Measure width={760}>
          <Eyebrow mark='ψ'>{t('eyebrow')}</Eyebrow>
          <SectionTitle gap={18} size={[28, 3.3, 46]}><MarkedText text={t('title')} /></SectionTitle>
          <Lead>{t('lead')}</Lead>
        </Measure>
        <SideTabs
          tabs={(
            <SideTabsList
              label={t('tabs.label')}
              tabs={LAWS.map((candidate) => ({ id: candidate.id, number: candidate.n, name: t(`laws.${candidate.id}.name`) }))}
              active={active}
              onSelect={(id) => { setActive(LAWS.find((candidate) => candidate.id === id)?.id ?? active) }}
              panelId={LAW_PANEL_ID}
              idPrefix={LAW_TAB_PREFIX}
            />
          )}
          panel={(
            <TabPanel className='lawp' id={LAW_PANEL_ID} labelledBy={tabDomId(LAW_TAB_PREFIX, law.id)}>
              <LawPanel
                figure={<LawFigure kind={law.figure} />}
                law={t(`laws.${law.id}.law`)}
                title={t(`laws.${law.id}.title`)}
                text={t(`laws.${law.id}.text`)}
              >
                <CodeBlock source={law.source} className='snip' style={{ marginTop: '0', lineHeight: law.lineHeight }} />
                <LawNote>{t(`laws.${law.id}.note`)}</LawNote>
                {law.id === 'sup' && (
                  <>
                    <SnippetLabel>{t('laws.sup.contexts')}</SnippetLabel>
                    <BrickRow bricks={t.items<string>('laws.sup.bricks').map((label) => ({ label }))} gap='14px 10px' paddingTop='6px' marginTop='14px' />
                  </>
                )}
              </LawPanel>
            </TabPanel>
          )}
        />
      </Container>
    </Section>
  )
}
