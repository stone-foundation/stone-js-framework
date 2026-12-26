import { JSX, ReactNode } from 'react'

export interface AnnouncementBarProps {
  /** The accessible name of the region. */
  label: string
  /** The short tag on the left. */
  tag: string
  /** The message. */
  children: ReactNode
  cta: { label: string, href: string }
  closeLabel: string
  onClose: () => void
}

/** A dismissible announcement bar: a tag, a message, a call to action, a close button. */
export function AnnouncementBar ({ label, tag, children, cta, closeLabel, onClose }: AnnouncementBarProps): JSX.Element {
  return (
    <aside className='beta-banner' role='region' aria-label={label}>
      <div className='beta-inner'>
        <span className='beta-tag'>{tag}</span>
        <p className='beta-msg'>{children}</p>
        <a className='beta-cta' href={cta.href} target='_blank' rel='noopener noreferrer'>
          {cta.label} <span aria-hidden='true'>↗</span>
        </a>
        <button className='beta-close' type='button' onClick={onClose} aria-label={closeLabel}>
          <span aria-hidden='true'>×</span>
        </button>
      </div>
    </aside>
  )
}
