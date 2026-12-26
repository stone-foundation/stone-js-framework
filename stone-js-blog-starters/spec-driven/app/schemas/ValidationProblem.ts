import { z } from 'zod'

/**
 * What a refusal looks like (the `422` row of the spec): a message and the reasons, listed per place
 * (`body.title`). The error handler produces it and the contract publishes it.
 */
export const ValidationProblem = z.object({
  message: z.string(),
  errors: z.record(z.string(), z.array(z.string()))
})

export type ValidationProblemView = z.infer<typeof ValidationProblem>
