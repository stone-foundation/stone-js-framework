import { OpenApiConfig } from '../options/OpenApiBlueprint'
import { OpenApiCommand, openApiCommandOptions } from '../commands/OpenApiCommand'
import { BlueprintContext, IBlueprint, NextMiddleware, SetupError, type MetaMiddleware } from '@stone-js/core'
import { OpenApiHandler, resolveContractRoutes } from '../OpenApiHandler'

/**
 * Build-phase middleware: registers the two contract routes, with their paths taken from
 * configuration.
 *
 * A middleware rather than static route definitions on the blueprint, because the paths are
 * configurable and the blueprint constant is evaluated before the application has said anything.
 * Reading configuration is only safe once everything has been collected, which is why it reads
 * AFTER `next`, and it returns what `next` returned: a build-phase middleware that returns its own
 * value replaces the blueprint for every later phase.
 *
 * Both routes are added to `stone.router.definitions`, the same array the router scans, so nothing
 * here depends on the router package itself.
 *
 * Public by default: the specification of an API is what its clients are written from. The two routes
 * are protected like any other, by the options `stone.openapi.route` carries onto them (`auth`,
 * `authz`, `rateLimit`, `middleware`), and by no option of this module's own.
 *
 * Both carry `contract: false`, the opt-out every route has, because they are how the document is
 * served and not part of what it describes. A contract listing `/openapi.json` would be a contract of
 * the tool, and a spec written from the code would carry `/docs` for as long as the module is on. To
 * document one of them anyway, describe it under `stone.openapi.routes`.
 *
 * @param context - The blueprint context.
 * @param next - The next blueprint middleware.
 * @returns The blueprint.
 */
export const OpenApiRoutesMiddleware = async (
  context: BlueprintContext<IBlueprint>,
  next: NextMiddleware<BlueprintContext<IBlueprint>, IBlueprint>
): Promise<IBlueprint> => {
  const blueprint = await next(context)
  const options = blueprint.get<OpenApiConfig>('stone.openapi', {})
  const { json, docs } = resolveContractRoutes(options.route)

  // The explorer loads the document it shows: with the document not served, it needs to be told where
  // else it is, or the page would come up empty.
  if (json === undefined && docs !== undefined && options.swaggerUi?.specUrl === undefined) {
    throw new SetupError(
      'The API explorer needs the OpenAPI document to show, and `stone.openapi.route.json` is false, so ' +
      'this application does not serve it. Serve the document, set `stone.openapi.route.docs` to false, ' +
      'or say where the document is hosted with `stone.openapi.swaggerUi.specUrl`.'
    )
  }

  // The console adapter boots the whole application before a command runs, which is the most complete
  // place to produce the document: every schema class gets its services.
  if (blueprint.get<string>('stone.adapter.platform') === 'node_console') {
    blueprint.add('stone.adapter.commands', [
      { options: openApiCommandOptions, isClass: true, module: OpenApiCommand }
    ])
  }

  // What the application wrote for a route (`auth`, `rateLimit`, `middleware`...) is spread first: the
  // path, the method, the name, the opt-out and the handler are what make it this module's route, and
  // are not for the options to replace.
  if (json !== undefined) {
    blueprint.add('stone.router.definitions', [
      {
        ...json.options,
        path: json.path,
        method: 'GET',
        name: 'openapi.spec',
        contract: false,
        handler: { module: OpenApiHandler, action: 'spec', isClass: true }
      }
    ])
  }

  // `docs: false` serves the machine-readable contract only, which is what you want when the
  // explorer is hosted elsewhere or must not be public.
  if (docs !== undefined) {
    blueprint.add('stone.router.definitions', [
      {
        ...docs.options,
        path: docs.path,
        method: 'GET',
        name: 'openapi.docs',
        contract: false,
        handler: { module: OpenApiHandler, action: 'docs', isClass: true }
      }
    ])
  }

  return blueprint
}

/**
 * Meta blueprint middleware for the OpenAPI module.
 */
export const MetaOpenApiRoutesMiddleware: MetaMiddleware<BlueprintContext<IBlueprint>, IBlueprint> = {
  module: OpenApiRoutesMiddleware,
  priority: 5
}
