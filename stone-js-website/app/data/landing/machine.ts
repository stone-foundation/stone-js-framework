import { listing } from './listing'
import http from '../snippets/landing/machine.http.txt?raw'
import web from '../snippets/landing/machine.web.txt?raw'
import mobile from '../snippets/landing/machine.mobile.txt?raw'
import cli from '../snippets/landing/machine.cli.txt?raw'
import agent from '../snippets/landing/machine.agent.txt?raw'

/**
 * The machine's facts: which contexts there are, in the order of the tabs and of the rotation, what each one adds with
 * `npm i`, and which file the domain listing belongs to. The words about a context (its tab, its title, the sentence
 * under the machine) are copy, in the `landing-machine` catalog, keyed by `key`.
 */
export type ContextKey = 'node' | 'lambda' | 'edge' | 'browser' | 'mobile' | 'cli' | 'agent'

/** What the domain code looks like in a context: the contexts of one kind share a listing (or a family of listings). */
export type ContextKind = 'http' | 'web' | 'mobile' | 'cli' | 'agent'

export interface MachineContext {
  key: ContextKey
  kind: ContextKind
  /** What `npm i` adds for this context. */
  pkg: string
  /** The file the domain listing belongs to. */
  file: string
}

/** How long a context stays on screen before the machine moves to the next one. */
export const ROTATION_MS = 4200

export const CONTEXTS: readonly MachineContext[] = [
  { key: 'node', kind: 'http', pkg: '@stone-js/node-http-adapter', file: 'app/TasksHandler.ts' },
  { key: 'lambda', kind: 'http', pkg: '@stone-js/aws-lambda-http-adapter', file: 'app/TasksHandler.ts' },
  { key: 'edge', kind: 'http', pkg: '@stone-js/fetch-adapter @stone-js/edge-adapter', file: 'app/TasksHandler.ts' },
  { key: 'browser', kind: 'web', pkg: '@stone-js/browser-adapter @stone-js/use-react', file: 'app/TasksPage.tsx' },
  { key: 'mobile', kind: 'mobile', pkg: '@stone-js/react-native-adapter @stone-js/use-react-native', file: 'app/TasksScreen.tsx' },
  { key: 'cli', kind: 'cli', pkg: '@stone-js/node-cli-adapter', file: 'app/TasksCommand.ts' },
  { key: 'agent', kind: 'agent', pkg: '@stone-js/mcp @stone-js/node-http-adapter', file: 'app/TasksHandler.ts' }
]

/**
 * The part the developer writes, per kind of context. The domain (`tasks`) is the same service everywhere; only the
 * entry point changes. Listings are content, not code: they are text files, so no tool that reads source text rewrites them.
 */
export const DOMAIN_SOURCES: Readonly<Record<ContextKind, string>> = {
  http: listing(http),
  web: listing(web),
  mobile: listing(mobile),
  cli: listing(cli),
  agent: listing(agent)
}
