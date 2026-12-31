import { defineBuilderConfig } from '@stone-js/cli'

/**
 * Build-time configuration. `mcpDev` configures `stone mcp`, the server your coding agent starts to
 * look the framework up and to read what this app declares. It is development tooling: nothing in
 * `app/` imports it and a production build carries none of it.
 */
export default defineBuilderConfig({
  mcpDev: {
    name: 'agent-superpowers',
    tools: [
      {
        // Your own tools run inside the `stone mcp` process, not inside the app. A tool may take
        // arguments: give it an `inputSchema`, a Zod shape or a JSON Schema, and the agent is told
        // the arguments and they are validated before the handler runs.
        name: 'project_notes',
        description: 'Conventions of this project, for the coding agent.',
        handler: () => ({
          stack: 'Stone.js on Node HTTP, declarative decorators, one domain: tasks',
          layout: 'app/TaskController (HTTP and MCP routes), TaskService (rules), TaskStore (storage)',
          state: 'Services keep nothing between events. Tasks live in a store the app chooses (MemoryTaskStore).',
          tests: 'npm test boots the real app with createTestApp and mocks nothing from @stone-js',
          tip: 'Call stone_app and stone_routes to see what this app declares. Run stone dev once first.'
        })
      }
    ]
  }
})
