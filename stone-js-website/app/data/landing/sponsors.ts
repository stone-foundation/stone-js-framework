/**
 * What sponsorship pays for, how the wall of names is laid out, and what to say to a visitor who wants to sponsor before there is
 * a page for it. The words are in the `landing-sponsors` catalog, keyed by the same ids.
 */
import { LANDING_LINKS } from './links'

export const FUNDS = ['maintenance', 'documentation', 'releases'] as const

/** An empty place on the wall. */
export const WALL_SLOTS = 4

/** Faces of backers, as placeholders until there are names. */
export const WALL_AVATARS = 12

/** Where a sponsor writes to, until sponsorship opens online. */
export const SPONSOR_EMAIL = 'sponsoring.stonejs@stone-foundation.org'

/** The ways to help that cost nothing, each with the destination it leads to. */
export const HELP_WAYS: ReadonlyArray<{ id: string, href: string }> = [
  { id: 'feedback', href: LANDING_LINKS.discussions },
  { id: 'issues', href: LANDING_LINKS.issues },
  { id: 'contribute', href: LANDING_LINKS.contribute }
]
