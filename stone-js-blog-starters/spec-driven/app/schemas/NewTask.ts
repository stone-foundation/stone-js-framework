import { z } from 'zod'

/**
 * The executable half of `specs/001-create-task.md`.
 *
 * This one value is imported by the route (`validation` option), read by `@stone-js/openapi` to
 * publish the contract, and can be imported by a web form or a mobile screen to give the person the
 * same answer before the request leaves. Change a rule in the spec first, then here.
 *
 * - The title is trimmed first, so `"   "` is blank (AC-2, AC-4).
 * - It is text (AC-5) of 1 to 120 characters (AC-4, AC-6, AC-7).
 * - Nothing else is read: Zod drops unknown keys, so a caller cannot send `id` or `done` (AC-3).
 */
export const NewTask = z.object({
  title: z
    .string({ error: 'The title is required and must be text.' })
    .trim()
    .min(1, 'The title is required.')
    .max(120, 'The title is at most 120 characters.')
})

export type NewTaskInput = z.infer<typeof NewTask>
