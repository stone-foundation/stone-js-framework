import { FocusEvent, JSX, ReactNode } from 'react'
import { CodeBlock } from './CodeBlock'
import { Tabs } from './Tabs'

export interface MachineFrameProps {
  /** The equation above the machine. */
  formula: ReactNode
  /** The sentence under it. */
  caption: ReactNode
  /** The rotation waits while the pointer or the focus is inside the machine. */
  onMouseEnter: () => void
  onMouseLeave: () => void
  onFocus: () => void
  onBlur: (event: FocusEvent<HTMLElement>) => void
  children: ReactNode
}

/** The machine: an equation, three columns (the part you write, the choice, the result) and a sentence that says what happened. */
export function MachineFrame ({ formula, caption, onMouseEnter, onMouseLeave, onFocus, onBlur, children }: MachineFrameProps): JSX.Element {
  return (
    <div className='machine' style={{ marginTop: '56px' }} onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave} onFocus={onFocus} onBlur={onBlur}>
      {formula}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'stretch', gap: '24px 20px' }}>{children}</div>
      <p className='m' style={{ margin: '22px 0 0', textAlign: 'center', fontSize: '13px', color: 'var(--gres)', minHeight: '22px' }}>{caption}</p>
    </div>
  )
}

export interface MachineColumnProps {
  className: string
  /** The CSS `flex` of the column. */
  flex: string
  /** Centre the column when it wraps onto its own line. */
  centered?: boolean
  heading: ReactNode
  children: ReactNode
}

/** One column of the machine, under its own heading. */
export function MachineColumn ({ className, flex, centered = false, heading, children }: MachineColumnProps): JSX.Element {
  return (
    <div className={className} style={{ flex, minWidth: '0', display: 'flex', flexDirection: 'column', margin: centered ? '0 auto' : undefined }}>
      {heading}
      {children}
    </div>
  )
}

export interface DomainPaneProps {
  /** The caption in the window's bar. */
  windowLabel: string
  /** The listing: what the developer writes. */
  source: string
  /** The caption of the second part ("Context"). */
  contextLabel: string
  /** What follows it ("what you add"). */
  addLabel: string
  /** The command that adds the context. */
  command: string
}

/** A window with the code the developer writes, and under it the one line the context adds. */
export function DomainPane ({ windowLabel, source, contextLabel, addLabel, command }: DomainPaneProps): JSX.Element {
  return (
    <div className='pane' style={{ flex: '1' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 16px', borderBottom: '1px solid var(--trait)', background: 'var(--fonte2)' }}>
        <i style={{ width: '10px', height: '10px', borderRadius: '50%', background: 'var(--gres)', opacity: '.5' }} />
        <i style={{ width: '10px', height: '10px', borderRadius: '50%', background: 'var(--cuivre)' }} />
        <i style={{ width: '10px', height: '10px', borderRadius: '50%', background: 'var(--braise)' }} />
        <span className='m' style={{ marginLeft: 'auto', fontSize: '11px', letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--gres)' }}>{windowLabel}</span>
      </div>
      <div className='dp-min' style={{ minHeight: '420px' }}>
        <CodeBlock source={source} className='m' style={{ margin: '0', fontSize: '13px', lineHeight: '1.75', overflowX: 'auto', padding: '18px 22px 14px' }} />
      </div>
      <div className='m' style={{ margin: '0 22px', padding: '12px 0 4px', borderTop: '1px dashed var(--trait)', fontSize: '11px', letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--gres)' }}>
        <span style={{ color: 'var(--braiset)' }}>{contextLabel}</span>
        {' '}
        {addLabel}
      </div>
      <div className='m' style={{ margin: '0 22px', padding: '0 0 16px', fontSize: '12.5px', color: 'var(--gres)', wordBreak: 'break-all' }}>
        <span style={{ color: 'var(--braise)' }}>$</span>
        {' '}
        {command}
      </div>
    </div>
  )
}

/** The panel the resolution is drawn in. */
export function ResolutionPane ({ children }: { children: ReactNode }): JSX.Element {
  return (
    <div className='pane mc-pane' style={{ flex: '1', display: 'flex', alignItems: 'center', padding: '14px 16px', minHeight: '320px' }}>
      <div style={{ width: '100%' }}>{children}</div>
    </div>
  )
}

export interface ContextTabsProps {
  label: string
  /** One tab per context. */
  tabs: ReadonlyArray<{ id: string, label: string }>
  active: string
  onSelect: (id: string) => void
}

/** The contexts as a column of tabs, each with a small lamp that lights when it is the one on show. */
export function ContextTabs ({ label, tabs, active, onSelect }: ContextTabsProps): JSX.Element {
  return (
    <Tabs
      label={label}
      tabs={tabs.map((tab) => ({ id: tab.id, content: <><i />{tab.label}</> }))}
      active={active}
      onSelect={onSelect}
      tabClassName='ctx'
      className='mc-tabs'
      style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}
    />
  )
}
