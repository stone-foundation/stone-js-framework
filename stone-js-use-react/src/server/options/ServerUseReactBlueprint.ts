import { NODE_CONSOLE_PLATFORM } from '@stone-js/router'
import { metaServerUseReactBlueprintMiddleware } from '../middleware/BlueprintMiddleware'
import { internalUseReactBlueprint } from '../../options/InternalUseReactBlueprint'
import { UseReactBlueprint } from '@stone-js/use-react-core'

/**
 * Middleware for the React blueprint.
 */
internalUseReactBlueprint.stone.useReact.ignorePlatforms = [NODE_CONSOLE_PLATFORM]
internalUseReactBlueprint.stone.blueprint = { middleware: metaServerUseReactBlueprintMiddleware }

/**
 * Default blueprint for a React-based Stone.js application.
 *
 * - Defines middleware, lifecycle hooks, and the default HTML template path.
 */
export const useReactBlueprint: UseReactBlueprint = internalUseReactBlueprint
