import { JSX, ReactNode } from 'react'
import { Tabs } from './Tabs'

/** A tab list down the left, its panel to the right. They stack when there is no room for both. */
export function SideTabs ({ tabs, panel }: { tabs: ReactNode, panel: ReactNode }): JSX.Element {
  return (
    <div style={{ marginTop: '48px', display: 'flex', flexWrap: 'wrap', alignItems: 'stretch', gap: '24px 28px' }}>
      {tabs}
      {panel}
    </div>
  )
}

export interface TabPanelProps {
  id: string
  /** The DOM id of the tab that controls this panel. */
  labelledBy: string
  className?: string
  children: ReactNode
}

/** The panel a tab list controls. */
export function TabPanel ({ id, labelledBy, className, children }: TabPanelProps): JSX.Element {
  return <div className={className} id={id} role='tabpanel' aria-labelledby={labelledBy}>{children}</div>
}

export interface SideTabsListProps {
  /** The accessible name of the tab list. */
  label: string
  tabs: ReadonlyArray<{ id: string, number: string, name: string }>
  active: string
  onSelect: (id: string) => void
  /** The id of the panel the tabs control. */
  panelId: string
  /** What each tab's DOM id starts with. */
  idPrefix: string
}

/** The stacked tab list of a `SideTabs`: a number and a name per tab, arrow keys to move, one tab in the tab order. */
export function SideTabsList ({ label, tabs, active, onSelect, panelId, idPrefix }: SideTabsListProps): JSX.Element {
  return (
    <Tabs
      label={label}
      tabs={tabs.map((tab) => ({ id: tab.id, content: <><i>{tab.number}</i>{tab.name}</> }))}
      active={active}
      onSelect={onSelect}
      tabClassName='lawb'
      panelId={panelId}
      idPrefix={idPrefix}
      vertical
      style={{ flex: '0 0 280px', display: 'flex', flexDirection: 'column', gap: '6px', justifyContent: 'center' }}
    />
  )
}
