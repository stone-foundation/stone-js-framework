import type { MiddlewareOptions } from '@stone-js/core'
import '@stone-js/router'

/**
 * The router declares its layer to the core: `@Middleware({ layer: 'router' })` compiles for whoever imports
 * the router, and only for them. The core names no module, so a layer exists for the code that imports the
 * module that declares it. Compiled against the built declarations: the line below fails the compilation
 * when the router stops declaring its layer.
 */
export const routerLayer: MiddlewareOptions = { layer: 'router' }

// @ts-expect-error a layer nobody declared is not one: the core knows `app` and `kernel` only
export const unknownLayer: MiddlewareOptions = { layer: 'nobody-declared-this' }
