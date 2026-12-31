import { JSX, ReactNode } from 'react'
import { Tabs } from './Tabs'

export interface PanelTab {
  id: string
  /** The small caption above the name. */
  caption: string
  /** The tab's name. */
  name: string
}

export interface TabbedPanelProps {
  /** The accessible name of the tab strip. */
  label: string
  tabs: readonly PanelTab[]
  active: string
  onSelect: (id: string) => void
  /** The left half. */
  main: ReactNode
  /** The right half, a little darker and lit from within. */
  side: ReactNode
}

/** A dark card with a strip of tabs on top, and under it two halves: the explanation and the demonstration. */
export function TabbedPanel ({ label, tabs, active, onSelect, main, side }: TabbedPanelProps): JSX.Element {
  return (
    <div className='dk' style={{ marginTop: '48px', color: 'var(--ink)', background: 'var(--bg)', border: '1px solid var(--trait)', borderRadius: '28px', overflow: 'hidden' }}>
      <Tabs
        label={label}
        tabs={tabs.map((tab) => ({ id: tab.id, content: <><span className='k'>{tab.caption}</span><span className='nm'>{tab.name}</span></> }))}
        active={active}
        onSelect={onSelect}
        tabClassName='agt'
        style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', padding: '16px', borderBottom: '1px solid var(--trait)', background: 'var(--fonte)' }}
      />
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'stretch', minHeight: '420px' }}>
        <div className='ag-pan' style={{ flex: '1 1 440px', minWidth: '0', padding: '32px 36px' }}>{main}</div>
        <div className='ag-pan ag-side' style={{ flex: '1 1 420px', minWidth: '0', padding: '32px 36px', borderLeft: '1px solid var(--trait)', background: 'radial-gradient(70% 60% at 60% 40%, rgba(255,107,43,.1), transparent 75%)' }}>{side}</div>
      </div>
    </div>
  )
}
