import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import { useCollapse } from '../../hooks/useCollapse'
import { ALL_NAMES, DUST, ORBITS } from '../../data/landing/orbits'
import { CONTEXT_BRICKS, CREATE_COMMAND, DOCS_ROUTE, DOMAIN_BRICKS, HERO_IDEAS, INSTALL_ROUTE } from '../../data/landing/hero'
import { Atom } from '../../components/landing/Atom'
import { BrickRow } from '../../components/landing/Brick'
import { Button } from '../../components/landing/Button'
import { HeroBackdrop } from '../../components/landing/HeroBackdrop'
import { AtomStage, HeroCopy, HeroRow } from '../../components/landing/HeroRow'
import { DomainCard, HeroSplit } from '../../components/landing/HeroSplit'
import { IdeasIndex } from '../../components/landing/IdeasIndex'
import { MarkedText } from '../../components/landing/MarkedText'
import { ProblemStatement } from '../../components/landing/ProblemStatement'

/**
 * The first screen of the landing: the atom of the thesis, then the problem, the two words (domain and context) and the
 * four ideas the page is built on. It starts under the header (`LandingHeaderView`), which is pinned above it. The words come
 * from the `landing-hero` catalog.
 */
export function HeroView (): JSX.Element {
  const t = useT('landing-hero')
  const { chosen, atomEnter: handleObserve, enter: handleChip, leave: handleLeave, blur: handleBlur } = useCollapse(ALL_NAMES)
  const brick = (label: string, variant: 'flat' | 'lit' | 'cu' | undefined): { label: string, variant?: 'flat' | 'lit' | 'cu' } => ({ label, variant })

  return (
    <section className='sec dk hero-sec' style={{ position: 'relative', overflow: 'hidden' }}>
      <HeroBackdrop />
      <HeroRow>
        <HeroCopy
          eyebrow={t('hero.eyebrow')}
          title={<MarkedText text={t('hero.title')} />}
          lede={t('hero.lede')}
          actions={(
            <>
              <Button href={INSTALL_ROUTE} variant='primary'>
                <span className='m' style={{ fontWeight: '500' }}>{CREATE_COMMAND}</span>
              </Button>
              {' '}
              <Button href={DOCS_ROUTE} variant='ghost'>{t('hero.docs')}</Button>
            </>
          )}
          note={t('hero.note')}
        />
        <AtomStage
          atom={<Atom orbits={ORBITS} dust={DUST} chosen={chosen} onObserve={handleObserve} onChip={handleChip} onLeave={handleLeave} onBlur={handleBlur} />}
          chosen={chosen}
          hoverHint={t('atom.hover')}
          touchHint={t('atom.touch')}
          collapsedLabel={t('atom.collapsed')}
          status={chosen === null ? '' : t('atom.status', { name: chosen })}
        />
      </HeroRow>
      <ProblemStatement
        eyebrow={t('problem.eyebrow')}
        title={<MarkedText text={t('problem.title')} />}
        items={t.items<string>('problem.items')}
        conclusion={<MarkedText text={t('problem.conclusion')} />}
      />
      <HeroSplit
        title={<MarkedText text={t('split.title')} />}
        lede={t('split.lede')}
        left={(
          <DomainCard law={t('split.domain.law')} title={t('split.domain.title')} text={t('split.domain.text')}>
            <BrickRow bricks={t.items<string>('split.domain.bricks').map((label, i) => brick(label, DOMAIN_BRICKS[i]))} gap='10px' paddingTop='22px' />
          </DomainCard>
        )}
        right={(
          <DomainCard law={t('split.context.law')} title={t('split.context.title')} text={t('split.context.text')}>
            <BrickRow bricks={t.items<string>('split.context.bricks').map((label, i) => brick(label, CONTEXT_BRICKS[i]))} gap='14px 10px' paddingTop='28px' />
          </DomainCard>
        )}
      />
      <IdeasIndex
        heading={t('ideas.heading')}
        ideas={HERO_IDEAS.map((idea) => ({ number: idea.number, title: t(`ideas.${idea.id}.title`), text: t(`ideas.${idea.id}.text`), href: `#${idea.id}` }))}
      />
    </section>
  )
}
