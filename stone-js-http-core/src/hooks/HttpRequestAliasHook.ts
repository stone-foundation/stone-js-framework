import { IContainer, KernelHookListener } from '@stone-js/core'

/**
 * Name the event `request` in the container, at the `onEvent` stage.
 *
 * The kernel binds every incoming event under `event`, whatever the context: a command line, a
 * queue message and a scheduled tick are not requests, and the kernel does not know the word. An
 * HTTP event *is* one, and an application written for HTTP reads it as `container.make('request')`.
 * This is that name, bound where the word is true: it lives on the HTTP blueprint every HTTP adapter
 * starts from, and runs before any hook or middleware the application adds, so they find it.
 *
 * It is the same object as `event`, not a copy: a change made through one is seen through the other.
 *
 * @param container - The kernel's container, with the incoming event already bound as `event`.
 */
export const HttpRequestAliasHook: KernelHookListener = (container?: IContainer): void => {
  container?.instance('request', container.make('event'))
}
