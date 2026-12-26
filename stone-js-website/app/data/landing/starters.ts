/** The command that scaffolds a project. It is a command, so it is the same in every language. */
export const CREATE_COMMAND = 'npm create @stone-js'

/**
 * The kinds of project the starters cover, in the order the landing page lists them. What each one is for is a
 * word (`items.<id>` in the `landing-starters` catalog); the starters that embody it are names, so they stay here.
 */
export interface StarterGroup {
  id: string
  href: string
  /** The starters (or modules) that show it. */
  references: readonly string[]
}

export const STARTER_GROUPS: readonly StarterGroup[] = [
  { id: 'services', href: '/starters', references: ['basic-service', 'full-service'] },
  { id: 'web', href: '/starters', references: ['basic-react', 'full-react'] },
  { id: 'mobile', href: '/starters', references: ['basic-react-native'] },
  { id: 'serverless', href: '/starters', references: ['aws', 'gcp', 'azure', 'fetch'] },
  { id: 'realtime', href: '/starters', references: ['realtime chat', 'event-bus'] },
  { id: 'agents', href: '/starters', references: ['mcp', 'mcp-dev'] }
]
