import { JSX } from 'react'

/** The two pills joined by a thread of light: who talks to whom. Decorative. */
export function Wire ({ from, to }: { from: string, to: string }): JSX.Element {
  return (
    <div aria-hidden='true' style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
      <span className='m' style={{ padding: '8px 14px', border: '1px solid var(--trait)', borderRadius: '999px', fontSize: '12px', color: 'var(--gres)' }}>{from}</span>
      {' '}
      <span style={{ flex: '1', height: '2px', background: 'var(--trait)', position: 'relative', overflow: 'hidden' }}>
        <span className='lp-pulse' style={{ position: 'absolute', top: '0', left: '0', width: '30%', height: '2px', background: 'linear-gradient(90deg, transparent, #FF6B2B, transparent)' }} />
      </span>
      {' '}
      <span className='m' style={{ padding: '8px 14px', border: '1px solid var(--braise)', borderRadius: '999px', fontSize: '12px', color: 'var(--braiset)' }}>{to}</span>
    </div>
  )
}

export interface ConsoleLine {
  /** Who is speaking. */
  who: string
  msg: string
  /** The agent speaks in grey (`dim`), the server in copper (`ember`). */
  tone: 'dim' | 'ember'
}

export interface ConsoleProps {
  /** What the exchange is, for assistive technology: the window is a picture of a conversation. */
  label: string
  /** The lines printed so far. */
  lines: readonly ConsoleLine[]
  /** A sentence under the lines, once the console has something to conclude. */
  footnote?: string
}

/** A window with its three dots and the lines a console has printed so far. */
export function Console ({ label, lines, footnote }: ConsoleProps): JSX.Element {
  return (
    <div role='img' aria-label={label} style={{ marginTop: '18px', background: 'var(--fonte)', border: '1px solid var(--trait)', borderRadius: '16px', overflow: 'hidden' }}>
      <div style={{ display: 'flex', gap: '6px', padding: '12px 16px', borderBottom: '1px solid var(--trait)' }}>
        <i style={{ width: '10px', height: '10px', borderRadius: '50%', background: 'var(--trait)' }} />
        <i style={{ width: '10px', height: '10px', borderRadius: '50%', background: 'var(--trait)' }} />
        <i style={{ width: '10px', height: '10px', borderRadius: '50%', background: 'var(--trait)' }} />
      </div>
      <div className='m' style={{ padding: '18px 20px', fontSize: '13px', lineHeight: '1.7', minHeight: '236px' }}>
        {lines.map((line, i) => (
          <div key={i} className='lp-cl' style={{ display: 'flex', gap: '12px' }}>
            <span style={{ flex: '0 0 88px', color: line.tone === 'dim' ? 'var(--gres)' : 'var(--braiset)' }}>{line.who}</span>
            <span style={{ minWidth: '0', color: 'var(--ink)' }}>{line.msg}</span>
          </div>
        ))}
        {footnote !== undefined && <p className='m' style={{ margin: '16px 0 0', fontSize: '12px', color: 'var(--gres)' }}>{footnote}</p>}
      </div>
    </div>
  )
}
