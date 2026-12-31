import { IContainer, KernelHookListener } from '@stone-js/core'

/**
 * Name the event `request` in the container, at the `onEvent` stage.
 *
 * The kernel binds every incoming event under `event`, whatever the context. A navigation is the
 * browser's own request, and an application written for it (or for the same code on a server) reads
 * it as `container.make('request')`, as it does on the HTTP side. This is that name, bound where the
 * word is true: the browser and native adapters register it, the kernel does not.
 *
 * It is the same object as `event`, not a copy: a change made through one is seen through the other.
 *
 * @param container - The kernel's container, with the incoming event already bound as `event`.
 */
export const BrowserRequestAliasHook: KernelHookListener = (container?: IContainer): void => {
  container?.instance('request', container.make('event'))
}
