/**
 * The shape of a docs page as it is authored: `content/docs/<locale>/<id>.json`.
 *
 * A page is data, not markup: the words (and their inline markup, see `RichText`) live in the document, the code in the
 * snippet file next to it (`content/docs/snippets/<id>.txt`), and `BlocksView` turns the blocks into components.
 * Translating a page is writing another file with the same blocks, in the same order.
 */

/** Inline content (a string with the inline markup of `RichText`), or blocks. */
export type DocBody = string | DocBlock[]

/** One row of an options table. */
export interface DocPropRow {
  name: string
  type: string
  default?: string
  required?: boolean
  /** Inline content. */
  desc: string
}

/** One stage of a lifecycle timeline. */
export interface DocStage {
  phase: string
  title: string
  detail: string
  hooks?: string[]
  collapse?: boolean
}

/** What a capsule of a diagram stands for: the subject (`core`), a context it meets, a client, a piece of the domain, a store, or something that is not yours (`ghost`). */
export type DocDiagramKind = 'core' | 'context' | 'client' | 'domain' | 'store' | 'ghost'

/** One capsule of a diagram. The words are the author's: `label` is the name, `sub` the line under it. */
export interface DocDiagramNode {
  label: string
  sub?: string
  kind?: DocDiagramKind
}

/** One connector of a diagram, between two nodes given by their position in `nodes`. */
export interface DocDiagramEdge {
  from: number
  to: number
  /** Perpendicular bend, in viewBox units (positive curves one way, negative the other). */
  curve?: number
  /** Arrow direction (`to` by default). */
  dir?: 'to' | 'both' | 'none'
  /** Animate a travelling flow along the connector. */
  flow?: boolean
  /** Draw it dashed: a bypass, a "metadata only" hop. */
  dashed?: boolean
  /** A short label riding the connector. */
  label?: string
}

/** One file of a multi-file listing: a single `code`, or a `decl` and `imp` pair (the two paradigms). Values are snippet ids. */
export interface DocCodeFile {
  name: string
  lang?: string
  code?: string
  decl?: string
  imp?: string
}

export type DocBlock =
  /** A heading. With an `id` it is an anchored section (the docs); without, a plain heading (the blog). */
  | { type: 'h2' | 'h3', id?: string, text: string }
  | { type: 'p', text: string }
  | { type: 'list', ordered?: boolean, items: string[] }
  | { type: 'code', snippet: string, file?: string, lang?: string }
  | { type: 'codetabs', decl: string, imp: string, file?: string, lang?: string }
  | { type: 'codegroup', files: DocCodeFile[] }
  | { type: 'callout', kind?: 'note' | 'important' | 'future', title?: string, body: DocBody }
  | { type: 'principle', principle: DocBody, incarnation: DocBody }
  | { type: 'define', term: string, glossary?: string, body: DocBody }
  | { type: 'aphorism', text: string, cite?: string }
  | { type: 'props', nameHeader?: string, rows: DocPropRow[] }
  | { type: 'table', head: string[], rows: string[][] }
  | { type: 'seealso', links: Array<{ title: string, path: string }> }
  | { type: 'glossary', terms: Array<{ term: string, dim?: string, def: string }> }
  | { type: 'button', href: string, text: string }
  | { type: 'lifecycle', caption?: string, stages: DocStage[] }
  /** A conceptual diagram: a `flow` (a sequence) or a `hub` (one core and its satellites). The caption is also its accessible name. */
  | { type: 'diagram', layout?: 'flow' | 'hub', height?: number, caption: string, nodes: DocDiagramNode[], edges?: DocDiagramEdge[] }
  /** The module catalogue, drawn by the view from the ecosystem data. */
  | { type: 'catalog' }
  /**
   * A prompt to copy into an AI assistant. `slot` is where it sits (`docs:<page id>`, see `PromptFact`): the prompt shown is the
   * newest one allowed for that slot. `module` is the registry id a module prompt is about, set for the pages that have one.
   */
  | { type: 'prompt', slot: string, module?: string }

export interface DocDocument {
  head: { title: string, description: string }
  eyebrow: string
  title: string
  /** Inline content. */
  lead: string
  blocks: DocBlock[]
}

/** The block types, for the content check. */
export const DOC_BLOCK_TYPES = ['h2', 'h3', 'p', 'list', 'code', 'codetabs', 'codegroup', 'callout', 'principle', 'define', 'aphorism', 'props', 'table', 'seealso', 'glossary', 'button', 'lifecycle', 'diagram', 'catalog', 'prompt'] as const

/** What the docs tree says about a page. */
export interface DocPageEntry {
  /** The content id: `start/install`, `index`, `di/index`. */
  id: string
  path: string
  soon?: boolean
}

export interface DocSectionEntry {
  id: string
  items: DocPageEntry[]
}

export interface DocTree { sections: DocSectionEntry[] }
