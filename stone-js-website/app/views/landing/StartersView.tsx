import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import { LANDING_LINKS } from '../../data/landing/links'
import { PACKAGE_COUNT } from '../../data/landing/proof'
import { CREATE_COMMAND, STARTER_GROUPS } from '../../data/landing/starters'
import { CommandChip } from '../../components/landing/CommandChip'
import { SplitHeader } from '../../components/landing/Headers'
import { Eyebrow, Lead, Note, SectionTitle, TextLink } from '../../components/landing/SectionText'
import { Ledger, LedgerRow } from '../../components/landing/Ledger'
import { Container, Section } from '../../components/landing/Section'

/** Then build: the kinds of project the starters cover, and the command that scaffolds one. */
export function StartersView (): JSX.Element {
  const t = useT('landing-starters')
  return (
    <Section id='starters' tone='lt' pad={[112, 104]}>
      <Container>
        <SplitHeader gap='24px 48px' aside={<CommandChip command={CREATE_COMMAND} size='inline' />}>
          <Eyebrow>{t('eyebrow')}</Eyebrow>
          <SectionTitle size={[28, 3.4, 44]} gap={14}>{t('title')}</SectionTitle>
          <Lead style={{ maxWidth: '560px' }}>{t('lead')}</Lead>
        </SplitHeader>
        <Ledger>
          {STARTER_GROUPS.map((group) => (
            <LedgerRow
              key={group.id}
              href={group.href}
              title={t(`items.${group.id}.title`)}
              text={t(`items.${group.id}.text`)}
              references={group.references}
            />
          ))}
        </Ledger>
        <Note gap={28}>
          {t('footnote.packages', { count: PACKAGE_COUNT })}
          {' '}
          <TextLink href={LANDING_LINKS.ecosystem}>{t('footnote.link')}</TextLink>
        </Note>
      </Container>
    </Section>
  )
}
