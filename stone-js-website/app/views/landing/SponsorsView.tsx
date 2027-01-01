import { JSX, useState } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '../../hooks/useT'
import { FUNDS, WALL_AVATARS, WALL_SLOTS } from '../../data/landing/sponsors'
import { MarkedText } from '../../components/landing/MarkedText'
import { ArcBackdrop } from '../../components/landing/ArcBackdrop'
import { ActionButton, ActionRow } from '../../components/landing/Button'
import { DotField } from '../../components/landing/DotField'
import { Eyebrow, Lead, Note, SectionTitle } from '../../components/landing/SectionText'
import { IconCard, IconCardRow } from '../../components/landing/IconCard'
import { BookIcon, IconProps, RocketIcon, WrenchIcon } from '../../components/landing/LineIcons'
import { Container, Measure, Section } from '../../components/landing/Section'
import { SponsorWall } from '../../components/landing/SponsorWall'
import { SponsorDialog } from './SponsorDialog'

const FUND_ICONS: Record<typeof FUNDS[number], (props: IconProps) => JSX.Element> = {
  maintenance: WrenchIcon,
  documentation: BookIcon,
  releases: RocketIcon
}

/**
 * Support: what sponsorship pays for, and the wall where the first names will go. Sponsorship is not open online yet, so the two calls
 * to action open a dialog that says so, gives the address to write to and the ways to help today. The dialog is drawn in the body of
 * the page, out of the section that clips its layers, and only once the visitor has asked for it.
 */
export function SponsorsView (): JSX.Element {
  const t = useT('landing-sponsors')
  const [open, setOpen] = useState(false)
  return (
    <Section id='sponsors' tone='lt' pad={[120, 124]} layered>
      <DotField />
      <ArcBackdrop />
      <Container relative>
        <Measure width={720}>
          <Eyebrow>{t('eyebrow')}</Eyebrow>
          <SectionTitle size={[30, 3.4, 46]} gap={14}><MarkedText text={t('title')} /></SectionTitle>
          <Lead style={{ maxWidth: '600px' }}>{t('lead')}</Lead>
        </Measure>
        <IconCardRow kind='equation' gap={48} between={18}>
          {FUNDS.map((fund) => {
            const Icon = FUND_ICONS[fund]
            return (
              <IconCard key={fund} kind='fund' icon={<Icon size={24} />} title={t(`funds.${fund}.title`)}>
                {t(`funds.${fund}.text`)}
              </IconCard>
            )
          })}
        </IconCardRow>
        <SponsorWall
          sponsors={{ title: t('wall.sponsors.title'), caption: t('wall.sponsors.caption'), slot: t('wall.sponsors.slot'), slots: WALL_SLOTS }}
          backers={{ title: t('wall.backers.title'), caption: t('wall.backers.caption'), avatars: WALL_AVATARS }}
          footer={
            <>
              <Note>{t('wall.note')}</Note>
              <ActionRow>
                <ActionButton variant='primary' expanded={open} onPress={() => setOpen(true)}>{t('wall.become')}</ActionButton>
                {' '}
                <ActionButton variant='ghost' expanded={open} onPress={() => setOpen(true)}>{t('wall.help')}</ActionButton>
              </ActionRow>
            </>
          }
        />
      </Container>
      {open && createPortal(<SponsorDialog onClose={() => setOpen(false)} />, document.body)}
    </Section>
  )
}
