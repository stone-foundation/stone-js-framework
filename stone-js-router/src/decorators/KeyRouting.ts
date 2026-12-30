import { addBlueprint, classDecoratorLegacyWrapper, ClassType } from '@stone-js/core'
import { KeyRoutingConfig } from '../keyRoutingDeclarations'
import { KeyRoutingBlueprint, keyRoutingBlueprint } from '../options/KeyRoutingBlueprint'

/**
 * Options for the `@KeyRouting` decorator.
 */
export interface KeyRoutingOptions extends KeyRoutingConfig {}

/**
 * Class decorator: enable the light key-router (route events by key, not by path).
 *
 * The event-routing sibling of `@Routing()`: it makes the light router the kernel event handler, so
 * any adapter that runs the kernel routes its events, keyed by a configurable property, to the
 * matching handler (bus events, realtime gateways, CLI commands...). Bundlers tree-shake the full
 * router away when only this is used.
 *
 * It works next to `@Routing()`, in one application: an event that carries a routing key goes to its
 * key route, any other event (an HTTP request) goes to its path route, and neither answers for the
 * other. A key nobody routes is ignored, or a `KeyRoutingError` with `strict: true`, and is never
 * offered to the path routes.
 *
 * @param options - The key-routing configuration.
 * @returns A class decorator.
 *
 * @example
 * ```typescript
 * @KeyRouting({ source: 'detail-type' })
 * @AwsLambda()
 * @StoneApp({ name: 'consumer' })
 * export class Application {}
 * ```
 */
export const KeyRouting = <T extends ClassType = ClassType>(options: KeyRoutingOptions = {}): ClassDecorator => {
  return classDecoratorLegacyWrapper<T>((target: T, context: ClassDecoratorContext<T>): undefined => {
    addBlueprint(target, context, keyRoutingBlueprint, { stone: { keyRouting: options } } as unknown as KeyRoutingBlueprint)
  })
}
