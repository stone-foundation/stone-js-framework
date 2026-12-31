/**
 * The primary navigation: where each entry leads. The words are in the `chrome` catalog under `header.nav.<id>`.
 * An entry without a `href` takes its address from the site configuration (`social.<id>`).
 */
export interface NavigationEntry {
  id: 'docs' | 'modules' | 'starters' | 'blog' | 'manifesto'
  href?: string
  external?: boolean
}

export const NAVIGATION: NavigationEntry[] = [
  { id: 'docs', href: '/docs' },
  { id: 'modules', href: '/ecosystem' },
  { id: 'starters', href: '/starters' },
  { id: 'blog', href: '/blog' },
  { id: 'manifesto', external: true }
]
