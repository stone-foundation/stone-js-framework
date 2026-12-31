import { IBlueprint } from '@stone-js/core'
import { IncomingMessage } from 'node:http'
import { resolveHttpMethodOverride } from '@stone-js/http-core'

/**
 * Resolve a safe HTTP method override for fullstack forms, for a Node request.
 *
 * The rule is `resolveHttpMethodOverride` of `@stone-js/http-core`, the one every HTTP adapter applies:
 * only a `POST` is overridden, only to `PUT`, `PATCH` or `DELETE`, the `X-HTTP-Method-Override` header
 * wins over the `$method$` field, and `stone.http.allowMethodOverride` can turn it off. This reads the
 * three things the rule needs from a Node `IncomingMessage` and the blueprint, and nothing more: a
 * copy of the rule here is what let the other adapters drift from it.
 *
 * @param blueprint - The application blueprint.
 * @param rawEvent - The incoming Node request.
 * @param bodyOverride - The `$method$` value extracted from the parsed body/form (if any).
 * @returns The overridden method (upper-case), or undefined to keep the original method.
 */
export function resolveMethodOverride (
  blueprint: IBlueprint,
  rawEvent: IncomingMessage,
  bodyOverride?: unknown
): string | undefined {
  return resolveHttpMethodOverride({
    allowed: blueprint.get<boolean>('stone.http.allowMethodOverride', false),
    method: rawEvent.method,
    headers: rawEvent.headers,
    bodyOverride
  })
}
