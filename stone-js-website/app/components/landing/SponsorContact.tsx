import { JSX, ReactNode } from 'react'
import { ExternalLink } from '../starters/CardLinks'
import { CommandLine } from '../starters/CommandLine'

export interface SponsorContactProps {
  title: string
  /** Why there is no sponsorship page yet. */
  lead: string
  sponsor: {
    title: string
    text: string
    /** The address, shown as text a visitor can select. */
    email: string
    /** Opens the visitor's mail program on a message with its subject already written. */
    mail: { href: string, label: string }
    /** The button that copies the address: the clipboard is the caller's. */
    copy: ReactNode
  }
  help: {
    title: string
    ways: ReadonlyArray<{ id: string, title: string, text: string, href: string }>
  }
}

/** What a visitor who wants to sponsor reads before sponsorship opens online: how to write to us, and how to help today. */
export function SponsorContact ({ title, lead, sponsor, help }: SponsorContactProps): JSX.Element {
  return (
    <>
      <h3 className='st-title'>{title}</h3>
      <p className='st-about'>{lead}</p>
      <h4 className='sp-label'>{sponsor.title}</h4>
      <p className='st-about'>{sponsor.text}</p>
      <CommandLine command={sponsor.email}>{sponsor.copy}</CommandLine>
      <p className='sp-mail'><a className='st-link' href={sponsor.mail.href}>{sponsor.mail.label}</a></p>
      <h4 className='sp-label'>{help.title}</h4>
      <ul className='sp-ways'>
        {help.ways.map((way) => (
          <li key={way.id}>
            <ExternalLink href={way.href}>{way.title}</ExternalLink>
            <span className='st-about'>{way.text}</span>
          </li>
        ))}
      </ul>
    </>
  )
}
