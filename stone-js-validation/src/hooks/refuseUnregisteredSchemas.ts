import { ValidationOptions } from '../declarations'
import { VALIDATE_KEY } from '../decorators/constants'
import { ValidateMetadata } from '../decorators/Validate'
import { AdapterHookListenerContext, ClassType, SetupError, getMetadata, hasMetadata } from '@stone-js/core'

/** A route definition, as much of it as this check reads. The router is not imported: the kernel is agnostic. */
interface DefinitionLike {
  path?: unknown
  method?: unknown
  methods?: unknown
  handler?: unknown
  children?: unknown
  validation?: unknown
}

/** What a group passes down to its routes. */
interface Inherited {
  handler?: unknown
  validation?: unknown
}

/** A route that names a rule set, and where it says so. */
interface NamedRuleSet {
  /** The route as a person reads it: `POST /orders`. */
  route: string
  /** The name it asks for. */
  name: string
  /** Where the name is written: the route's own option, or the `@Validate` of its handler. */
  via: 'option' | 'decorator'
}

/** How many registered names the message lists before it counts the rest. */
const LISTED_NAMES = 12

/**
 * The handler a route ends up with once its group is merged in, as the route mapper merges it:
 * object handlers combine, and the child's wins when either side is a function.
 *
 * @param parent - The handler of the group above, if any.
 * @param child - The handler the definition declares, if any.
 * @returns The handler the route is dispatched to.
 */
function mergeHandlers (parent: unknown, child: unknown): unknown {
  if (child === undefined) { return parent }
  if (typeof parent === 'object' && parent !== null && typeof child === 'object' && child !== null) {
    return { ...parent, ...child }
  }
  return child
}

/**
 * What a handler declared with `@Validate`, read the way the route middleware reads it.
 *
 * @param handler - The handler a route is dispatched to.
 * @returns What the method the route calls declared, or `undefined`.
 */
function declaredOnHandler (handler: unknown): unknown {
  // A bare function, or no handler at all, declares nothing: it has no `module` to read metadata from.
  const { module, action } = (handler ?? {}) as { module?: unknown, action?: string | symbol }

  if (typeof module !== 'function' || !hasMetadata(module as ClassType, VALIDATE_KEY)) { return undefined }

  const declarations = getMetadata<ClassType, ValidateMetadata[]>(module as ClassType, VALIDATE_KEY, [])

  // A single-handler module declares one; a controller declares one per method.
  return (action === undefined ? declarations[0] : declarations.find((declaration) => declaration.action === action))?.validation
}

/**
 * The route as a person reads it: its methods and its path, groups included.
 *
 * @param definition - The route definition.
 * @param ancestors - The paths of the groups it is declared in, outermost first.
 * @returns For example `POST /orders`.
 */
function describeRoute (definition: DefinitionLike, ancestors: string[]): string {
  const own = [definition.path].flat().filter((path) => typeof path === 'string' && path.length > 0).join(' | ')
  const methods = [...new Set([definition.method, definition.methods].flat().filter((method) => typeof method === 'string'))]

  // A route that names no method answers GET, as the route mapper reads it.
  const verbs = methods.length === 0 ? 'GET' : methods.join(', ')
  const path = `/${[...ancestors, own].join('/')}`.replace(/\/{2,}/g, '/')

  return `${verbs} ${path}`
}

/**
 * Every route that names a rule set, whether on the route or on its handler.
 *
 * A route's own option wins over what its group declares, and over the decorator, exactly as
 * `ValidateRouteMiddleware` reads them at request time. A group that names a rule set is read for
 * each of its routes, because it is each of them that fails.
 *
 * @param definitions - The route definitions, groups included.
 * @param inherited - What the group above declares.
 * @param ancestors - The paths of the groups above these definitions.
 * @returns The names that routes ask for.
 */
function namedRuleSets (definitions: unknown[], inherited: Inherited = {}, ancestors: string[] = []): NamedRuleSet[] {
  return definitions.flatMap((candidate) => {
    // Whatever the blueprint holds is read, and what is not a definition names nothing: the router
    // reports a malformed definition itself, with a better message than a failure here would give.
    const definition = Object(candidate) as DefinitionLike
    // A key that is present wins, even with an `undefined` value, as in the route mapper's merge.
    const validation = 'validation' in definition ? definition.validation : inherited.validation
    const handler = mergeHandlers(inherited.handler, definition.handler)

    if (Array.isArray(definition.children) && definition.children.length > 0) {
      return namedRuleSets(definition.children, { validation, handler }, [...ancestors, [definition.path].flat().join(' | ')])
    }

    const declared = validation ?? declaredOnHandler(handler)

    return typeof declared === 'string'
      ? [{ route: describeRoute(definition, ancestors), name: declared, via: validation === undefined ? 'decorator' : 'option' }]
      : []
  })
}

/**
 * Startup check: refuses an application whose routes name a rule set nobody registered.
 *
 * A route says what it accepts by name (`validation: 'createUser'`, or `@Validate('createUser')`),
 * and the name is looked up in `stone.validation.schemas` when a request reaches the route. A name
 * that is not there was a `TypeError` at that moment: the application started, passed its checks and
 * answered 500 to the first caller of that route, in production, with nothing connecting the failure
 * to the declaration. Whether a name resolves is known from the blueprint alone, so it is refused
 * here, once, when the application starts, naming the route, the name and the names that exist.
 *
 * It runs when the adapter starts, not while the blueprint is built: an `afterConfigure` may still
 * register names then, and it is complete before the first event. An application with a
 * configuration marked `live` is left alone, because a live configuration is applied again for each
 * event and may register a name later than any startup can see. So is one that skips its route
 * middleware (`stone.router.skipMiddleware`), which never reads the declarations.
 *
 * @param context - The adapter hook context, carrying the blueprint.
 * @throws {SetupError} Naming every route whose rule set is not registered.
 */
export function refuseUnregisteredSchemas ({ blueprint }: AdapterHookListenerContext): void {
  if (blueprint.get<unknown[]>('stone.liveConfigurations', []).length > 0) { return }
  if (blueprint.get<boolean>('stone.router.skipMiddleware', false)) { return }

  const registry = blueprint.get<ValidationOptions>('stone.validation', {}).schemas ?? {}
  // A single-handler application has no route: its one handler may carry `@Validate` too.
  const single = declaredOnHandler(blueprint.get<unknown>('stone.kernel.eventHandler'))

  const unregistered = [
    ...namedRuleSets(blueprint.get<unknown[]>('stone.router.definitions', [])),
    ...(typeof single === 'string' ? [{ route: 'The application handler', name: single, via: 'decorator' as const }] : [])
  ].filter(({ name }) => registry[name] === undefined)

  if (unregistered.length === 0) { return }

  const known = Object.keys(registry).sort((a, b) => a.localeCompare(b))
  const listed = known.slice(0, LISTED_NAMES).join(', ')
  const overflow = known.length > LISTED_NAMES ? `, and ${known.length - LISTED_NAMES} more` : ''
  const registered = known.length === 0 ? 'No rule set is registered.' : `Registered: ${listed}${overflow}.`

  throw new SetupError(
    'Some routes name a validation rule set that is not registered, so each would answer 500 to every request:\n' +
    unregistered.map(({ route, name, via }) => {
      const what = via === 'option' ? `names \`validation: '${name}'\`` : `carries \`@Validate('${name}')\``
      return `  - ${route} ${what}.`
    }).join('\n') +
    `\n${registered}\n` +
    'Register the name (`@ValidationSchema(\'name\')` on a schema class, or ' +
    '`blueprint.set(\'stone.validation.schemas\', { name: { … } })`), or declare the rules inline on the route.'
  )
}
