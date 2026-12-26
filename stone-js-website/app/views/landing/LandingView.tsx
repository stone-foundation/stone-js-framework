import { JSX, useRef } from 'react'
import { useReveal } from '../../hooks/useReveal'
import { DOORWAY, JOINTS, JointSpec } from '../../data/landing/joints'
import { Doorway, Joint, VeinContinuation } from '../../components/landing/Joint'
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

/** The joint that opens a section, named after it in `JOINTS`. */
function JointBefore ({ section }: { section: keyof typeof JOINTS }): JSX.Element {
  const { above, below, radius, vein }: JointSpec = JOINTS[section]
  return <Joint above={above} below={below} radius={radius}>{vein === true ? <VeinContinuation /> : undefined}</Joint>
}

/**
 * The landing page, "Le Continuum". Sections alternate obsidian and paper. Between two sections, a joint: the section
 * above is a flat sheet laid over the next one, its corners rounded a little more at every step, until the last joint
 * closes into the doorway of the mark. Each section is a view of its own, with its own catalog; this view only orders them.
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
          <JointBefore section='stack' />
          <Guarded name='stack'><StackView /></Guarded>
          <JointBefore section='core' />
          <Guarded name='core'><CoreView /></Guarded>
          <JointBefore section='agents' />
          <Guarded name='agents'><AgentsView /></Guarded>
          <JointBefore section='principle' />
          <Guarded name='principle'><PrincipleView /></Guarded>
          <JointBefore section='record' />
          <Guarded name='record'><RecordView /></Guarded>
          <JointBefore section='paradigms' />
          <Guarded name='paradigms'><ParadigmsView /></Guarded>
          <JointBefore section='starters' />
          <Guarded name='starters'><StartersView /></Guarded>
          <JointBefore section='proof' />
          <Guarded name='proof'><ProofView /></Guarded>
          <JointBefore section='production' />
          <Guarded name='production'><ProductionView /></Guarded>
          <JointBefore section='blog' />
          <Guarded name='blog'><BlogView posts={posts} /></Guarded>
          <JointBefore section='faq' />
          <Guarded name='faq'><FaqView /></Guarded>
          <JointBefore section='manifesto' />
          <Guarded name='manifesto'><ManifestoView /></Guarded>
          <JointBefore section='sponsors' />
          <Guarded name='sponsors'><SponsorsView /></Guarded>
          <Doorway above={DOORWAY.above} below={DOORWAY.below} height={DOORWAY.height} />
          <Guarded name='finale'><FinaleView /></Guarded>
          <LandingFooterView />
        </div>
      </main>
    </BareShellView>
  )
}
