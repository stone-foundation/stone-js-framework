import { JSX, useEffect, useState } from 'react'
import { ChevronIcon } from '../icons/Icons'
import { LinkComponent } from '../types'

export interface SidebarPage { id: string, title: string, path: string, soon?: boolean }
export interface SidebarSection { id: string, title: string, blurb: string, items: SidebarPage[] }

export interface DocSidebarProps {
  label: string
  soonLabel: string
  sections: SidebarSection[]
  currentPath: string
  onNavigate?: () => void
  link?: LinkComponent
}

/** One page link (or a greyed placeholder for a page not written yet). */
function Item ({ item, currentPath, soonLabel, onNavigate, link: Link }: { item: SidebarPage, currentPath: string, soonLabel: string, onNavigate?: () => void, link?: LinkComponent }): JSX.Element {
  if (item.soon === true) {
    return <span className='side-link soon' aria-disabled='true'>{item.title}<span className='soon-tag'>{soonLabel}</span></span>
  }
  const className = `side-link ${currentPath === item.path ? 'active' : ''}`
  return Link !== undefined
    ? <Link to={item.path} className={className} onClick={onNavigate}>{item.title}</Link>
    : <a href={item.path} className={className} onClick={onNavigate}>{item.title}</a>
}

const hasPath = (section: SidebarSection, path: string): boolean => section.items.some((i) => i.path === path)

/** A collapsible section and its pages. The one holding the current page is open. */
function Section ({ section, currentPath, soonLabel, onNavigate, link }: { section: SidebarSection, currentPath: string, soonLabel: string, onNavigate?: () => void, link?: LinkComponent }): JSX.Element {
  const hasCurrent = hasPath(section, currentPath)
  const [override, setOverride] = useState<boolean | null>(null)
  const open = override ?? hasCurrent

  // When navigation lands in this section, reveal it: clear any manual toggle so the active page's section opens.
  useEffect(() => {
    if (hasCurrent) setOverride(null)
  }, [hasCurrent])

  return (
    <div className={`side-section ${open ? 'open' : ''}`}>
      <button className='side-head' aria-expanded={open} onClick={() => setOverride(!open)}>
        <span className='side-title'>{section.title}</span>
        <ChevronIcon className='side-chevron' />
      </button>
      {open && (
        <div className='side-body'>
          {section.blurb !== '' && <p className='side-blurb'>{section.blurb}</p>}
          <ul>{section.items.map((item) => <li key={item.path}><Item item={item} currentPath={currentPath} soonLabel={soonLabel} onNavigate={onNavigate} link={link} /></li>)}</ul>
        </div>
      )}
    </div>
  )
}

/** The documentation sidebar: collapsible sections, the one holding the current page open by default. */
export function DocSidebar ({ label, soonLabel, sections, currentPath, onNavigate, link }: DocSidebarProps): JSX.Element {
  return (
    <nav className='doc-sidebar' aria-label={label}>
      {sections.map((section) => <Section key={section.id} section={section} currentPath={currentPath} soonLabel={soonLabel} onNavigate={onNavigate} link={link} />)}
    </nav>
  )
}
