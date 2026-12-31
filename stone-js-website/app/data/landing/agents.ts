import { listing } from './listing'
import appListing from '../snippets/landing/agents.app.txt?raw'
import devSetup from '../snippets/landing/agents.dev-setup.txt?raw'

/**
 * The agents section's facts: the two modules, who speaks in each console line, the tools the development server offers,
 * and the listings. What is said (the captions, the lines of the exchange) is copy, in the `landing-agents` catalog.
 */
export type AgentTabId = 'dev' | 'app'

export interface AgentTab {
  id: AgentTabId
  module: string
}

export const AGENT_TABS: readonly AgentTab[] = [
  { id: 'dev', module: '@stone-js/mcp-dev' },
  { id: 'app', module: '@stone-js/mcp' }
]

/** Who says a line of a console: the agent, or the server it talks to. */
export type Speaker = 'agent' | 'server'

/** The order of speakers in each console. The lines themselves are in the catalog, in the same order. */
export const SPEAKERS: Readonly<Record<AgentTabId, readonly Speaker[]>> = {
  dev: ['agent', 'server', 'agent', 'server', 'agent', 'server'],
  app: ['agent', 'server', 'agent', 'server', 'agent', 'server']
}

/** The number of lines a console shows once it is complete. */
export const CONSOLE_LENGTH = Math.max(SPEAKERS.dev.length, SPEAKERS.app.length)

/** One line of the console every 1.4 s. */
export const LINE_DELAY_MS = 1400

/** The tools the development server offers a coding agent. */
export const DEV_TOOLS: readonly string[] = ['stone_concept', 'stone_modules', 'stone_routes', 'stone_app', 'stone_search', 'stone_brief']

/** The terminal session that sets the development server up, as typed. */
export const DEV_SETUP = listing(devSetup)

/** The app side listing: the module, then the two routes that said they are tools. */
export const APP_LISTING = listing(appListing)
