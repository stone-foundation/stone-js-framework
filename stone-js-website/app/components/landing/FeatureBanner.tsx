import { JSX, ReactNode } from 'react'
import { Lead } from './SectionText'

export interface FeatureBannerProps {
  eyebrow: string
  title: ReactNode
  lead: string
  /** Short claims, each with a small check. */
  checks: readonly string[]
}

/** A centred banner on a dark card: a line, a title, a paragraph and the claims it stands on. */
export function FeatureBanner ({ eyebrow, title, lead, checks }: FeatureBannerProps): JSX.Element {
  return (
    <div className='dk ag-built' style={{ position: 'relative', overflow: 'hidden', marginTop: '72px', padding: '52px 48px 48px', textAlign: 'center', color: 'var(--ink)', background: 'var(--bg)', border: '1px solid var(--trait)', borderRadius: '28px' }}>
      <div aria-hidden='true' style={{ position: 'absolute', inset: '0', background: 'radial-gradient(60% 120% at 50% -20%, rgba(255,107,43,.2), transparent 70%)' }} />
      <div style={{ position: 'relative' }}>
        <p className='eb'>{eyebrow}</p>
        <h3 className='h2b' style={{ margin: '18px auto 0', maxWidth: '1000px', fontSize: 'clamp(22px, 2.4vw, 33px)' }}>{title}</h3>
        <Lead style={{ margin: '20px auto 0', maxWidth: '600px' }}>{lead}</Lead>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '12px', marginTop: '30px' }}>
          {checks.map((check) => (
            <span key={check} className='chk'>
              <i />
              {check}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}
