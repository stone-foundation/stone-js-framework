import { z } from 'zod'
import { Validator } from '../src/Validator'
import { ValidationError } from '../src/errors/ValidationError'

const failureOf = (run: () => unknown): ValidationError => {
  try {
    run()
  } catch (error) {
    return error as ValidationError
  }
  throw new Error('The validation was expected to fail.')
}

describe('what a failed validation hands to the application', () => {
  it('keeps the code of the rule that failed, so a handler can translate it for the caller of the request', () => {
    // `ValidationIssue.code` is declared ("engine/rule code, e.g. `too_small`"), and the Zod adapter
    // fills it. A Zod 4 schema is resolved through its Standard Schema entry first, an adapter that
    // reads `message` and `path` and nothing else, so the error reaches the application with an
    // English sentence and no way to know which rule produced it. Translating per request then takes
    // a process-wide hook on the engine, which a server answering several languages cannot use.
    const error = failureOf(() => Validator.create().assert(z.object({ age: z.number().min(18) }), { age: 3 }))

    expect(error.issues).toHaveLength(1)
    expect(error.issues[0].code).toBe('too_small')
  })
})
