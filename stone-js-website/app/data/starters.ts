import type { StarterFact, StarterKind, StarterParadigm, StarterSelection, StarterTarget, StarterTier } from '../contracts/data/starters'

/**
 * The starters: which templates exist, what each one targets, and how it is installed.
 * Facts only. The words about a starter (its title, its description, its About text) are copy: they live in the
 * `starters` catalog, keyed by the same id. The install commands are code, so they stay here, untranslated.
 *
 * The official matrix (tier x kind x paradigm) is generated from three short lists, and its copy is composed in the
 * catalog from the tier, the kind and the paradigm (`matrix.*`). A third party adds a starter with a PR that appends an
 * entry with `official: false` here and its `items.<id>.*` words in the catalog; first-party and community starters sit side
 * by side, the same way first-party and community modules do.
 */

/** The values of each filter, in display order. Their labels are in the catalog (`scope.*`, `target.*`, `paradigm.*`). */
export const STARTER_FILTERS: { [K in keyof StarterSelection]: Array<StarterSelection[K]> } = {
  scope: ['all', 'official', 'community'],
  target: ['all', 'backend', 'frontend', 'edge', 'full'],
  paradigm: ['all', 'decorators', 'define', 'both']
}

const BLOG_PACK = '@stone-js/blog-starters'
const FRAMEWORK = 'stone-js-framework/tree/main'
// `--` forwards the flags to the `stone` sub-command; without it npm would swallow them.
// `--starter <id>` names one starter; `--from <link>` adds the package that declares it. The
// official pack is the built-in default, so first-party starters need the id alone.
const command = (id: string): string => `npm create @stone-js@latest my-app -- --starter ${id}`
const blogCommand = (id: string): string => `npm create @stone-js@latest my-app -- --from ${BLOG_PACK} --starter ${id}`

/** A first-party starter from the blog's opt-in pack. */
function blogStarter (id: string, blogSlug: string): StarterFact {
  return {
    id,
    official: true,
    target: 'backend',
    paradigm: 'decorators',
    command: blogCommand(id),
    source: `${FRAMEWORK}/stone-js-blog-starters/${id}`,
    author: 'Stone Foundation',
    blogSlug
  }
}

const TIERS: StarterTier[] = ['basic', 'standard', 'full']
const KINDS: Array<{ id: StarterKind, target: StarterTarget }> = [
  { id: 'react', target: 'frontend' },
  { id: 'service', target: 'backend' }
]
/** The scaffolds are named after the style (`declarative`, `imperative`); the registry groups them by paradigm. */
const STYLES: Array<{ id: string, paradigm: StarterParadigm }> = [
  { id: 'declarative', paradigm: 'decorators' },
  { id: 'imperative', paradigm: 'define' }
]

/** Generate the first-party matrix: tier x kind x paradigm. */
function officialMatrix (): StarterFact[] {
  const out: StarterFact[] = []
  for (const tier of TIERS) {
    for (const kind of KINDS) {
      for (const style of STYLES) {
        const id = `${tier}-${kind.id}-${style.id}`
        out.push({
          id,
          official: true,
          target: kind.target,
          paradigm: style.paradigm,
          command: command(id),
          source: `${FRAMEWORK}/stone-js-starters/${id}`,
          author: 'Stone Foundation',
          matrix: { tier, kind: kind.id }
        })
      }
    }
  }
  return out
}

export const STARTERS: StarterFact[] = [
  {
    id: 'continuum-showcase',
    official: true,
    target: 'full',
    paradigm: 'both',
    command: command('continuum-showcase'),
    source: `${FRAMEWORK}/stone-js-starters/continuum-showcase`,
    author: 'Stone Foundation'
  },
  {
    id: 'basic-react-native-declarative',
    official: true,
    target: 'frontend',
    paradigm: 'decorators',
    command: command('basic-react-native-declarative'),
    source: `${FRAMEWORK}/stone-js-starters/basic-react-native-declarative`,
    author: 'Stone Foundation'
  },
  {
    id: 'basic-react-native-imperative',
    official: true,
    target: 'frontend',
    paradigm: 'define',
    command: command('basic-react-native-imperative'),
    source: `${FRAMEWORK}/stone-js-starters/basic-react-native-imperative`,
    author: 'Stone Foundation'
  },
  {
    id: 'monorepo-declarative',
    official: true,
    target: 'full',
    paradigm: 'decorators',
    command: command('monorepo-declarative'),
    source: `${FRAMEWORK}/stone-js-starters/monorepo-declarative`,
    author: 'Stone Foundation'
  },
  blogStarter('realtime-chat', 'real-time-features'),
  blogStarter('multi-tenant', 'multi-tenant-subdomains'),
  blogStarter('isomorphic-validation', 'isomorphic-validation'),
  blogStarter('stateless-auth', 'stateless-auth-at-the-edge'),
  blogStarter('agent-superpowers', 'agent-superpowers'),
  blogStarter('openapi-contract', 'openapi-from-your-schemas'),
  blogStarter('signed-url-uploads', 'signed-url-file-uploads'),
  blogStarter('spec-driven', 'spec-driven-development'),
  blogStarter('one-domain-three-runtimes', 'one-domain-three-runtimes'),
  ...officialMatrix()
]
