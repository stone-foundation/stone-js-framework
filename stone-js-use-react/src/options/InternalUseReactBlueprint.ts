import { MetaReactRuntime } from '../ReactRuntime'
import { UseReactBlueprint } from '@stone-js/use-react-core'
import { MetaUseReactServiceProvider } from '../UseReactServiceProvider'

/**
 * Default blueprint for a React-based Stone.js application.
 *
 * - Defines middleware, lifecycle hooks, and the default HTML template path.
 *
 * Internal: the browser and the server variants complete it, and the public `useReactBlueprint` is
 * the one they hand out. It lives in a file of its own so that the build keeps it off the public
 * entry point.
 */
export const internalUseReactBlueprint: UseReactBlueprint = {
  stone: {
    useReact: {},
    services: [MetaReactRuntime],
    providers: [MetaUseReactServiceProvider]
  }
}
