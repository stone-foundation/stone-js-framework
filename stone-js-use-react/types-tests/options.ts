import { UseReact, type UseReactBlueprint, type UseReactConfig, type UseReactOptions } from '@stone-js/use-react'

/**
 * The options the web renderer reads from `stone.useReact`, written the way an application writes them.
 *
 * `UseReactPageInternals` reads `viewTransitions` and `scrollRestoration` (both default to `true`),
 * and neither was in the type, so `@UseReact({ scrollRestoration: false })` failed to compile while
 * working at run time. Inputs only: nothing an application reads changes.
 */

export const config: UseReactConfig = { viewTransitions: false, scrollRestoration: false }

export const options: UseReactOptions = { viewTransitions: true, scrollRestoration: true }

export const blueprint: UseReactBlueprint = { stone: { useReact: { viewTransitions: false, scrollRestoration: false } } }

@UseReact({ viewTransitions: false, scrollRestoration: false })
export class Application {}

// Only a boolean turns them on or off.
// @ts-expect-error a string is not a switch
export const notABoolean: UseReactConfig = { viewTransitions: 'yes' }
