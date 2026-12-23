import { z } from 'zod'
import { ApiResource, Resource, ResourceSchema } from '@stone-js/resources'

/**
 * TaskResource
 *
 * What leaves the API for a task. The route names it with `resource: 'task'`, the handler returns the
 * whole domain task, and this schema decides what is published: whatever it does not describe, such
 * as `createdAt`, is not sent. The contract publishes the same schema as the response, so the
 * document and the answer cannot say two things.
 *
 * `@ApiResource()` registers the class under the name the route uses.
 */
@ApiResource('task')
export class TaskResource extends Resource {
  schema (): ResourceSchema {
    return z.object({ id: z.string(), title: z.string(), done: z.boolean() })
  }
}
