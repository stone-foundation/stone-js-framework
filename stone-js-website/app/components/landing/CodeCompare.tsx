import { JSX, ReactNode } from 'react'
import { CodeBlock } from './CodeBlock'

export interface CodePane {
  /** What the listing is. */
  label: ReactNode
  source: string
}

export interface CodeCompareProps {
  left: CodePane
  right: CodePane
  /** What stands on the seam between the two listings. */
  badge: ReactNode
  /** A line under the panel. */
  note: ReactNode
}

function Pane ({ label, source }: CodePane): JSX.Element {
  return (
    <div style={{ flex: '1 1 250px', minWidth: '0', padding: '22px 24px 24px' }}>
      <p className='snl' style={{ margin: '0' }}>{label}</p>
      <CodeBlock className='snip' source={source} style={{ background: 'var(--bg)' }} />
    </div>
  )
}

/** Two listings side by side, a badge on the seam, a note underneath: the same thing written two ways. */
export function CodeCompare ({ left, right, badge, note }: CodeCompareProps): JSX.Element {
  return (
    <div style={{ flex: '1 1 560px', minWidth: '0', border: '1px solid var(--trait)', borderRadius: '28px', background: 'var(--fonte)', overflow: 'hidden' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'stretch' }}>
        <Pane {...left} />
        <div className='pdiv' aria-hidden='true' style={{ flex: '0 0 1px', background: 'var(--trait)', position: 'relative' }}>
          <span className='m' style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', padding: '7px 10px', borderRadius: '999px', background: 'var(--bg)', border: '1px solid var(--braise)', fontSize: '12px', color: 'var(--braiset)' }}>
            {badge}
          </span>
        </div>
        <Pane {...right} />
      </div>
      <p className='m' style={{ margin: '0', padding: '14px 24px', borderTop: '1px solid var(--trait)', fontSize: '12.5px', color: 'var(--gres)' }}>
        <span style={{ color: 'var(--braise)' }}>→</span>
        {' '}
        {note}
      </p>
    </div>
  )
}
