import { JSX } from 'react'

/** A network to share to: its name and the address that opens its share form. */
export interface ShareLink {
  id: string
  name: string
  href: string
}

export interface ShareBarProps {
  /** The accessible name of the whole bar. */
  groupLabel: string
  /** The word that opens the bar. */
  label: string
  links: ShareLink[]
  copyLabel: string
  copiedLabel: string
  /** Whether the address was just copied. */
  copied: boolean
  onCopy: () => void
  /** The native share sheet (shown on touch devices by the stylesheet). */
  nativeLabel: string
  nativeName: string
  onNative: () => void
}

/** The share bar of an article: a button per network, a copy-link button, and the native share sheet. Clicks are the caller's. */
export function ShareBar ({ groupLabel, label, links, copyLabel, copiedLabel, copied, onCopy, nativeLabel, nativeName, onNative }: ShareBarProps): JSX.Element {
  return (
    <div className='sharebar' aria-label={groupLabel}>
      <span className='sharebar-label'>{label}</span>
      {links.map((link) => (
        <a key={link.id} className='sharebar-btn' href={link.href} target='_blank' rel='noopener noreferrer'>{link.name}</a>
      ))}
      <button className='sharebar-btn' onClick={onCopy}>{copied ? copiedLabel : copyLabel}</button>
      <button className='sharebar-btn sharebar-native' onClick={onNative} aria-label={nativeName}>{nativeLabel}</button>
    </div>
  )
}
