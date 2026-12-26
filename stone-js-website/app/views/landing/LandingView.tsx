import { JSX, useRef } from 'react'
import { useReveal } from '../../hooks/useReveal'
import { DOORWAY } from '../../data/landing/doorway'
import { Doorway } from '../../components/landing/Doorway'
import { SvgDefs } from '../../components/landing/SvgDefs'
import { BareShellView } from '../chrome/BareShellView'
import type { BlogPostSummary } from '../../contracts/content/blog'
import { AgentsView } from './AgentsView'
import { BlogView } from './BlogView'
import { CoreView } from './CoreView'
import { FaqView } from './FaqView'
import { FinaleView } from './FinaleView'
import { HeroView } from './HeroView'
import { LandingHeaderView } from './LandingHeaderView'
import { LandingFooterView } from './LandingFooterView'
import { MachineView } from './MachineView'
import { ManifestoView } from './ManifestoView'
import { MarqueeView } from './MarqueeView'
import { ParadigmsView } from './ParadigmsView'
import { PrincipleView } from './PrincipleView'
import { ProductionView } from './ProductionView'
import { ProofView } from './ProofView'
import { RecordView } from './RecordView'
import { SectionBoundary } from './SectionBoundary'
import { SponsorsView } from './SponsorsView'
import { StackView } from './StackView'
import { StartersView } from './StartersView'

/** One section, guarded so that a failing one is skipped instead of blanking the page. */
const Guarded = ({ name, children }: { name: string, children: JSX.Element }): JSX.Element => <SectionBoundary name={name}>{children}</SectionBoundary>

/**
 * The landing page, "Le Continuum". Sections alternate obsidian and paper. Paper is the ground and the obsidian sections are
 * sheets laid on it: the stylesheet rounds their corners wherever they meet paper, and the last boundary closes into the
 * doorway of the mark. Each section is a view of its own, with its own catalog; this view only orders them.
 */
export function LandingView ({ posts }: { posts: BlogPostSummary[] }): JSX.Element {
  const root = useRef<HTMLDivElement>(null)
  useReveal(root)
  return (
    <BareShellView>
      <main>
        <div className='lp' id='top' ref={root}>
          <SvgDefs />
          <Guarded name='header'><LandingHeaderView /></Guarded>
          <Guarded name='hero'><HeroView /></Guarded>
          <Guarded name='machine'><MachineView /></Guarded>
          <Guarded name='marquee'><MarqueeView /></Guarded>
          <Guarded name='stack'><StackView /></Guarded>
          <Guarded name='core'><CoreView /></Guarded>
          <Guarded name='agents'><AgentsView /></Guarded>
          <Guarded name='principle'><PrincipleView /></Guarded>
          <Guarded name='record'><RecordView /></Guarded>
          <Guarded name='paradigms'><ParadigmsView /></Guarded>
          <Guarded name='starters'><StartersView /></Guarded>
          <Guarded name='proof'><ProofView /></Guarded>
          <Guarded name='production'><ProductionView /></Guarded>
          <Guarded name='blog'><BlogView posts={posts} /></Guarded>
          <Guarded name='faq'><FaqView /></Guarded>
          <Guarded name='manifesto'><ManifestoView /></Guarded>
          <Guarded name='sponsors'><SponsorsView /></Guarded>
          <Doorway height={DOORWAY.height} />
          <Guarded name='finale'><FinaleView /></Guarded>
          <LandingFooterView />
        </div>
      </main>
    </BareShellView>
  )
}
