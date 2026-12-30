import { Promiseable } from '@stone-js/core'
import { Resource } from './Resource'
import { IContractChecker } from './ContractChecker'
import { ContractViolationPolicy, ResourceContext, ResourceOutput, ResourceSchema } from './declarations'

/**
 * What an imperatively-defined resource declares.
 *
 * The same three things a class declares, so neither paradigm can do something the other cannot.
 */
export interface ResourceDefinition<Model = unknown> {
  /** The contract: what this resource exposes. A schema, or a function returning one. */
  schema: ResourceSchema | ((context: ResourceContext) => ResourceSchema | Promise<ResourceSchema>)
  /** Named subsets a caller may ask for, each with its own schema. */
  fragments?: Record<string, ResourceSchema> | ((context: ResourceContext) => Record<string, ResourceSchema> | Promise<Record<string, ResourceSchema>>)
  /** Optional hook to shape or complete the model before it meets the schema. */
  data?: (model: Model, context: ResourceContext) => Promiseable<unknown>
}

/**
 * The imperative way to define a resource: an object instead of a class.
 *
 * Parity is the rule, so this declares exactly what a class declares and gets exactly what a class
 * gets. It needs nothing injected: this module reads schemas with its own checker.
 *
 * @param definition - The schema, and optionally fragments and a `data()` hook.
 * @param dependencies - Optional explicit services, for a resource used outside a request.
 * @returns A resource.
 *
 * @example
 * ```ts
 * export const userResource = defineResource<User>({
 *   schema: z.object({ id: z.number(), name: z.string() }),
 *   fragments: { summary: z.object({ id: z.number() }) },
 *   data: async (user) => ({ ...user, posts: await posts.titlesOf(user.id) })
 * })
 * ```
 */
export function defineResource<Model = unknown, Output extends ResourceOutput = ResourceOutput> (
  definition: ResourceDefinition<Model>,
  dependencies: { checker?: IContractChecker, onViolation?: ContractViolationPolicy } = {}
): Resource<Model, Output> {
  // Assigned after construction, not through it: the class constructor is the container's, and it
  // only reads names this module binds. An explicit object is the imperative form's business.
  const resource = new class extends Resource<Model, Output> {
    constructor () {
      super()
      if (dependencies.checker !== undefined) { this.checker = dependencies.checker }
      if (dependencies.onViolation !== undefined) { this.onViolation = dependencies.onViolation }
    }

    /**
     * Whatever the definition holds, as it holds it.
     *
     * `schema()` is allowed to be asynchronous, which is not the same as always being so. A static
     * schema wrapped in a promise cannot be read by anything that reads it synchronously, and the
     * contract derivation is one of those: it published an empty schema for every resource defined
     * this way. A value is answered as a value, and a function that returns a promise still does, so
     * whoever waits for it keeps working, as the projection here does.
     */
    schema (context: ResourceContext): ResourceSchema | Promise<ResourceSchema> {
      if (typeof definition.schema !== 'function') { return definition.schema }
      return (definition.schema as (c: ResourceContext) => ResourceSchema | Promise<ResourceSchema>)(context)
    }
  }()

  if (definition.fragments !== undefined) {
    const declared = definition.fragments
    // The same rule as the schema, and for the same reader: the selector a caller may use is only
    // documented when the names can be read without waiting.
    resource.fragments = (context: ResourceContext): Record<string, ResourceSchema> | Promise<Record<string, ResourceSchema>> => {
      if (typeof declared !== 'function') { return declared }
      return declared(context)
    }
  }

  if (definition.data !== undefined) {
    resource.data = definition.data
  }

  return resource
}
