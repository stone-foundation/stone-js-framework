import { CSSProperties, JSX, KeyboardEvent, ReactNode, useRef } from 'react'

export interface TabSpec {
  id: string
  /** What the tab shows. */
  content: ReactNode
}

export interface TabsProps {
  /** The accessible name of the tab list. */
  label: string
  tabs: readonly TabSpec[]
  /** The id of the selected tab. */
  active: string
  onSelect: (id: string) => void
  /** The class of every tab button. */
  tabClassName: string
  className?: string
  style?: CSSProperties
  /**
   * The id of the panel the tabs control. Given, the list behaves as a full tab widget: one tab in the tab order, its
   * panel linked by id, and the arrow keys, Home and End moving between the tabs.
   */
  panelId?: string
  /** What each tab's DOM id starts with, when the list controls a panel. Defaults to `<panelId>-tab-`. */
  idPrefix?: string
  /** The tabs are stacked: Up and Down move too, and the orientation is announced. */
  vertical?: boolean
  /** Something that sits in the list before the tabs (a caption). */
  children?: ReactNode
}

/** The DOM id of a tab, for the panel it controls to point back to it with `aria-labelledby`. */
export const tabDomId = (idPrefix: string, id: string): string => `${idPrefix}${id}`

/** A tab list: buttons with `role='tab'`, one of them selected. Local state stays with the caller, the list only reports a pick. */
export function Tabs ({ label, tabs, active, onSelect, tabClassName, className, style, panelId, idPrefix = `${panelId ?? ''}-tab-`, vertical = false, children }: TabsProps): JSX.Element {
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  const current = Math.max(0, tabs.findIndex((tab) => tab.id === active))

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const last = tabs.length - 1
    const moves: Partial<Record<string, number>> = {
      ArrowRight: Math.min(current + 1, last),
      ArrowLeft: Math.max(current - 1, 0),
      Home: 0,
      End: last
    }
    if (vertical) {
      moves.ArrowDown = Math.min(current + 1, last)
      moves.ArrowUp = Math.max(current - 1, 0)
    }
    const next = moves[event.key]
    if (next === undefined) return
    event.preventDefault()
    onSelect(tabs[next].id)
    buttons.current[next]?.focus()
  }

  return (
    <div className={className} role='tablist' aria-label={label} aria-orientation={vertical ? 'vertical' : undefined} onKeyDown={panelId === undefined ? undefined : onKeyDown} style={style}>
      {children}
      {tabs.map((tab, index) => (
        <button
          key={tab.id}
          ref={(element) => { buttons.current[index] = element }}
          id={panelId === undefined ? undefined : tabDomId(idPrefix, tab.id)}
          className={tabClassName}
          type='button'
          role='tab'
          aria-selected={tab.id === active}
          aria-controls={panelId}
          tabIndex={panelId === undefined ? undefined : index === current ? 0 : -1}
          onClick={() => { onSelect(tab.id) }}
        >
          {tab.content}
        </button>
      ))}
    </div>
  )
}
