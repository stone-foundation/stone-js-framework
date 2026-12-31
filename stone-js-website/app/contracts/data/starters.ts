export type StarterTarget = 'backend' | 'frontend' | 'edge' | 'full'

export type StarterParadigm = 'decorators' | 'define' | 'both'

export type StarterTier = 'basic' | 'standard' | 'full'

export type StarterKind = 'react' | 'service'

/** What a starter is, as written in the registry. */
export interface StarterFact {
  /** Stable id, also the `--starter <id>` value. */
  id: string
  /** First-party (Stone Foundation) vs third-party. */
  official: boolean
  target: StarterTarget
  paradigm: StarterParadigm
  /** The scaffold command, copied from the card. */
  command: string
  /** The source repository: a full URL, or a path inside the Foundation's GitHub organisation. */
  source: string
  author: string
  /** The blog recipe that ships this starter, if any. */
  blogSlug?: string
  /** Set on the generated official matrix: its words are composed from the tier and the kind. */
  matrix?: { tier: StarterTier, kind: StarterKind }
}

/** A starter as the site shows it: its source is a full URL. */
export interface Starter extends Omit<StarterFact, 'source'> {
  repo: string
}

/** What the visitor selected in the filter bar. */
export interface StarterSelection {
  scope: 'all' | 'official' | 'community'
  target: 'all' | StarterTarget
  paradigm: 'all' | StarterParadigm
}
