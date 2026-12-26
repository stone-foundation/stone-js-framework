import { z } from 'zod'

/**
 * The single source of truth for what a new task is.
 *
 * A plain value in a file of its own. The route reads it as its `validation` option and the form
 * validates against this exact object, so the two can never disagree. Nothing else lives here: the
 * form imports this file, not the controller, so no backend code travels to the browser with it.
 */
export const NewTask = z.object({
  title: z.string().min(1).max(120),
  done: z.boolean().optional()
})

/** What a client may send. */
export type NewTaskInput = z.infer<typeof NewTask>

/** What the API answers with: the input, completed. */
export interface Task {
  id: number
  title: string
  done: boolean
}
