import { z } from 'zod'

/**
 * A created task, as the system answers it (AC-1, AC-3, AC-8).
 *
 * It is the response half of the contract: `specs/openapi.json` publishes it as the body of the
 * `201`, and the acceptance tests parse every created task with it.
 */
export const Task = z.object({
  id: z.string().min(1),
  title: z.string(),
  done: z.boolean()
})

export type TaskView = z.infer<typeof Task>
