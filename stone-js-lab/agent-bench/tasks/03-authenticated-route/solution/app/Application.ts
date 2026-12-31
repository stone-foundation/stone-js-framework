import { LogLevel, defineStoneApp } from '@stone-js/core'
import { authBlueprint } from '@stone-js/auth'
import { routerBlueprint } from '@stone-js/router'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'

/**
 * Define Stone Application.
 */
export const Application = defineStoneApp(
  { name: 'MyApp', logger: { level: LogLevel.ERROR } },
  [routerBlueprint, nodeHttpAdapterBlueprint, authBlueprint]
)
