import { JSX, ReactNode } from 'react'

/** The frame of an interactive composer: a few groups of toggles and what they add up to. */
export function Composer ({ children }: { children: ReactNode }): JSX.Element {
  return <div className='cmp'>{children}</div>
}

export interface ToggleSpec {
  id: string
  /** What the toggle says. */
  label: string
}

export interface ToggleGroupProps {
  /** The accessible name of the group. */
  label: string
  toggles: readonly ToggleSpec[]
  /** The ids that are on. */
  pressed: readonly string[]
  onToggle: (id: string) => void
}

/** A group of toggle buttons, each one on or off. */
export function ToggleGroup ({ label, toggles, pressed, onToggle }: ToggleGroupProps): JSX.Element {
  return (
    <div role='group' aria-label={label} style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
      {toggles.map((toggle) => (
        <button key={toggle.id} className='tg' type='button' aria-pressed={pressed.includes(toggle.id)} onClick={() => { onToggle(toggle.id) }}>
          {toggle.label}
        </button>
      ))}
    </div>
  )
}

export interface ReadoutLine {
  text: string
  /** `ember` for decorators and notes, `plain` for the declaration they decorate. */
  tone: 'ember' | 'plain'
}

export interface ComposerReadoutProps {
  /** What the choice makes the app. */
  state: string
  /** The code the choice writes, one line each. */
  lines: readonly ReadoutLine[]
  /** What to install. */
  command: string
  /** A sentence that sums it up. */
  summary: string
}

const BOX = { border: '1px solid var(--trait)', borderRadius: '12px', background: 'var(--bg)' } as const

/** What a composer produced: the state it describes, the code, the install line and a summary. */
export function ComposerReadout ({ state, lines, command, summary }: ComposerReadoutProps): JSX.Element {
  return (
    <>
      <p className='m' style={{ margin: '22px 0 0', fontSize: '12.5px', color: 'var(--braiset)' }}>{state}</p>
      <div className='m' style={{ marginTop: '10px', padding: '14px 18px', ...BOX, fontSize: '13px', lineHeight: '1.75', minHeight: '150px' }}>
        {lines.map((line, i) => (
          <div key={i} style={{ whiteSpace: 'pre', minHeight: '1.75em', color: line.tone === 'ember' ? 'var(--braiset)' : 'var(--ink)' }}>{line.text}</div>
        ))}
      </div>
      <p className='m' style={{ margin: '14px 0 0', padding: '14px 18px', ...BOX, fontSize: '13px', wordBreak: 'break-word' }}>
        <span style={{ color: 'var(--braise)' }}>$</span>
        {' '}
        {command}
      </p>
      <p className='m' style={{ margin: '12px 4px 0', fontSize: '12.5px', color: 'var(--gres)' }}>{summary}</p>
    </>
  )
}
