import { JSX, useState } from 'react'
import { useT } from '../../hooks/useT'
import { useLineLoop } from '../../hooks/useLineLoop'
import { LANDING_LINKS } from '../../data/landing/links'
import { AGENT_TABS, AgentTabId, APP_LISTING, CONSOLE_LENGTH, DEV_SETUP, DEV_TOOLS, LINE_DELAY_MS, SPEAKERS } from '../../data/landing/agents'
import { Console, ConsoleLine, Wire } from '../../components/landing/AgentConsole'
import { CodeBlock } from '../../components/landing/CodeBlock'
import { FeatureBanner } from '../../components/landing/FeatureBanner'
import { HeadWithAside } from '../../components/landing/HeadWithAside'
import { MarkedText } from '../../components/landing/MarkedText'
import { NameList, PanelText, SnippetLabel } from '../../components/landing/PanelCopy'
import { Pullquote } from '../../components/landing/Pullquote'
import { Container, Section } from '../../components/landing/Section'
import { Eyebrow, Note, SectionTitle, TextLink } from '../../components/landing/SectionText'
import { TabbedPanel } from '../../components/landing/TabbedPanel'

/**
 * 04 Agents: two modules, one tab each. A console replays an exchange line by line, then starts again.
 * The words come from the `landing-agents` catalog; the listings are text files under `app/data/snippets/landing`.
 */
export function AgentsView (): JSX.Element {
  const t = useT('landing-agents')
  const [tab, setTab] = useState<AgentTabId>('dev')
  const loop = useLineLoop(CONSOLE_LENGTH, LINE_DELAY_MS, tab)

  const pick = (next: AgentTabId): void => {
    setTab(next)
    loop.restart()
  }

  /** The first lines of a console: the agent speaks in grey, the server in copper. */
  const consoleLines = (id: AgentTabId): ConsoleLine[] => {
    const lines = t.items<string>(`${id}.console.lines`)
    return SPEAKERS[id].slice(0, loop.shown).map((speaker, i) => ({
      who: speaker === 'agent' ? t('speaker') : t(`${id}.console.server`),
      msg: lines[i],
      tone: speaker === 'agent' ? 'dim' : 'ember'
    }))
  }

  return (
    <Section id='agents' tone='lt' pad={[112, 104]}>
      <Container>
        <HeadWithAside
          heading={(
            <>
              <Eyebrow index='04'>{t('eyebrow')}</Eyebrow>
              <SectionTitle gap={18} size={[28, 3.4, 50]}><MarkedText text={t('title')} /></SectionTitle>
            </>
          )}
          aside={t('lead')}
        />
        <TabbedPanel
          label={t('tabs.label')}
          tabs={AGENT_TABS.map((agent) => ({ id: agent.id, caption: t(`tabs.${agent.id}.caption`), name: agent.module }))}
          active={tab}
          onSelect={(id) => { pick(AGENT_TABS.find((agent) => agent.id === id)?.id ?? tab) }}
          main={tab === 'dev'
            ? (
              <>
                <PanelText><MarkedText text={t('dev.intro')} /></PanelText>
                <SnippetLabel>{t('dev.setup')}</SnippetLabel>
                <CodeBlock source={DEV_SETUP} className='snip' highlight={false} />
                <SnippetLabel>{t('dev.tools')}</SnippetLabel>
                <NameList names={DEV_TOOLS} />
                <Note gap={18}><TextLink href={LANDING_LINKS.withAgent}>{t('dev.guide')}</TextLink></Note>
              </>
              )
            : (
              <>
                <PanelText>{t('app.intro')}</PanelText>
                <SnippetLabel>{t('app.enable')}</SnippetLabel>
                <CodeBlock source={APP_LISTING} className='snip' />
              </>
              )}
          side={tab === 'dev'
            ? (
              <>
                <Wire from={t('dev.wire.from')} to={t('dev.wire.to')} />
                <Console label={t('dev.console.label')} lines={consoleLines('dev')} />
              </>
              )
            : (
              <>
                <Wire from={t('app.wire.from')} to={t('app.wire.to')} />
                <Console label={t('app.console.label')} lines={consoleLines('app')} footnote={t('app.console.footnote')} />
              </>
              )}
        />
        <Pullquote><MarkedText text={t('quote')} /></Pullquote>
        <FeatureBanner
          eyebrow={t('built.eyebrow')}
          title={<MarkedText text={t('built.title')} />}
          lead={t('built.lead')}
          checks={t.items<string>('built.checks')}
        />
      </Container>
    </Section>
  )
}
