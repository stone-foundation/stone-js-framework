/** The illustrations a card of the "Learn" band can carry: the atom, the adapters, the lock and the terminal. */
export type CoverKind = 'atom' | 'adapters' | 'lock' | 'terminal'

export const COVER_KINDS: readonly CoverKind[] = ['atom', 'adapters', 'lock', 'terminal']

/** Each known article keeps the cover that was drawn for its subject. */
const COVER_OF_SLUG: Readonly<Partial<Record<string, CoverKind>>> = {
  'introducing-stone-js': 'atom',
  'one-domain-three-runtimes': 'adapters',
  'stateless-auth-at-the-edge': 'lock',
  'agent-superpowers': 'terminal'
}

/**
 * The cover of a card: the one drawn for the article, or one chosen by position for a newer article that has none yet.
 *
 * @param slug - The article's slug.
 * @param index - The card's position in the band.
 * @returns The illustration to draw.
 */
export function coverFor (slug: string, index: number): CoverKind {
  return COVER_OF_SLUG[slug] ?? COVER_KINDS[index % COVER_KINDS.length] ?? 'atom'
}
