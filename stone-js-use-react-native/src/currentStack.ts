import { ScreenStack } from './ScreenStack'

/**
 * The one screen stack this application decided on, reachable without an event.
 *
 * Every other way of reaching the stack goes through the service container, which is scoped to an
 * event: that is right inside a screen, and impossible at the root. `registerRootComponent` mounts
 * the root before any event exists and outside every one that follows, so a component there has no
 * container to ask, and asking anyway is how {@link StoneNativeApp} failed at boot with
 * "no Stone context found".
 *
 * So the stack is published here too, at the moment the build phase decides which one it is. This is
 * not new state: a navigation stack spans events by nature, it is already a singleton on the
 * blueprint, and this is a second door to the same object rather than a second object.
 *
 * It assumes one application per process, which is what a React Native process is.
 *
 * **It is kept under a registry key, not in a variable of this module.** This module is compiled into
 * more than one bundle: the renderer, where the build phase publishes the stack, and the native
 * navigator (`./navigation`), which is a bundle of its own so that its native dependencies stay
 * optional, and which reads the stack from the root. A variable would be one per bundle, and the
 * navigator's would never be filled: the recommended root navigator threw "No screen stack yet" after
 * the build had published one. The same holds when a package manager installs two copies of this
 * package. A `Symbol.for` key is the same key in every copy, so every copy reaches the one stack.
 */
const CURRENT_SCREEN_STACK = Symbol.for('@stone-js/use-react-native/currentScreenStack')

type Registry = Record<symbol, ScreenStack | undefined>

/**
 * Publish the stack the application will use.
 *
 * @param stack - The stack the build phase decided on.
 */
export function setCurrentScreenStack (stack: ScreenStack): void {
  (globalThis as unknown as Registry)[CURRENT_SCREEN_STACK] = stack
}

/**
 * The stack the application decided on, if it has booted.
 *
 * @returns The stack, or `undefined` before the build phase has run.
 */
export function getCurrentScreenStack (): ScreenStack | undefined {
  return (globalThis as unknown as Registry)[CURRENT_SCREEN_STACK]
}
