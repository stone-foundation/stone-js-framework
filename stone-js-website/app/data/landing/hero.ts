/**
 * The hero's facts: where its links go, and the order of its pieces. What they say is copy, in the `landing-hero`
 * catalog, keyed by the ids below.
 */

/** A link of the landing's own header. The manifesto and the source live outside the site: they come from `app.site`. */
export interface NavRoute {
  id: 'docs' | 'modules' | 'starters' | 'blog'
  href: string
}

export const NAV_ROUTES: readonly NavRoute[] = [
  { id: 'docs', href: '/docs' },
  { id: 'modules', href: '/ecosystem' },
  { id: 'starters', href: '/starters' },
  { id: 'blog', href: '/blog' }
]

/** Where the main call to action leads. */
export const INSTALL_ROUTE = '/docs/start/install'
export const DOCS_ROUTE = '/docs'
/** Where the release notes are published. */
export const RELEASE_NOTES_ROUTE = '/blog'

/** What a visitor types to start. A command, not a sentence. */
export const CREATE_COMMAND = 'npm create @stone-js'

/** The four ideas the page is built on, in order. Each is a section of the page: the id is its anchor. */
export interface HeroIdea {
  id: 'context' | 'stack' | 'core' | 'agents'
  number: string
}

export const HERO_IDEAS: readonly HeroIdea[] = [
  { id: 'context', number: '01' },
  { id: 'stack', number: '02' },
  { id: 'core', number: '03' },
  { id: 'agents', number: '04' }
]

/** How the bricks of each card are drawn, in the order of the words in the catalog. */
export const DOMAIN_BRICKS = ['flat', 'flat', 'flat', 'flat'] as const
export const CONTEXT_BRICKS = ['lit', undefined, undefined, 'cu', undefined] as const
