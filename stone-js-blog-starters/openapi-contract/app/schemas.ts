import { z } from 'zod'

/**
 * What `POST /tasks` accepts.
 *
 * One schema, read twice: the validation module enforces it before the handler runs, and the contract
 * publishes it as the request body (`minLength` and `maxLength` included). Change it here and both
 * follow, because there is no second copy.
 */
export const NewTask = z.object({
  title: z.string().min(1).max(120)
})

export type NewTaskInput = z.infer<typeof NewTask>

/**
 * What a rejected request answers.
 *
 * The 422 is documented with this schema and sent by ValidationErrorHandler, so the document and the
 * answer are one declaration too.
 */
export const ValidationFailure = z.object({
  message: z.string(),
  errors: z.record(z.string(), z.array(z.string()))
})

export type ValidationFailureBody = z.infer<typeof ValidationFailure>
