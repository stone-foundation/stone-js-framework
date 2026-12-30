import { z } from 'zod'

export const NewTask = z.object({
  title: z.string().min(1).max(120),
  done: z.boolean().optional()
})

export type NewTaskInput = z.infer<typeof NewTask>
