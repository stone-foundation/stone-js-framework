/**
 * Where the landing page sends a visitor. Every destination is written once, here, and referred to by name:
 * a view never carries a URL of its own. Paths starting with `/` are pages of this site.
 */
export const LANDING_LINKS = {
  docs: '/docs',
  install: '/docs/start/install',
  withAgent: '/docs/start/with-an-agent',
  continuumDocs: '/docs/foundations/continuum',
  ecosystem: '/ecosystem',
  starters: '/starters',
  blog: '/blog',
  github: 'https://github.com/stone-foundation/stone-js-framework',
  discussions: 'https://github.com/stone-foundation/stone-js-framework/discussions',
  issues: 'https://github.com/stone-foundation/stone-js-framework/issues',
  contribute: 'https://github.com/stone-foundation/stone-js-framework/blob/main/CONTRIBUTING.md',
  stability: 'https://github.com/stone-foundation/stone-js-framework/blob/main/STABILITY.md',
  roadmap: 'https://github.com/stone-foundation/stone-js-framework/blob/main/ROADMAP.md',
  discord: 'https://discord.gg/3g93ppqMGH',
  manifesto: 'https://evens-stone.github.io/continuum-manifesto/manifesto',
  noowow: 'https://noowow.com/pro'
} as const

/** The name of a destination in {@link LANDING_LINKS}. */
export type LandingLink = keyof typeof LANDING_LINKS
