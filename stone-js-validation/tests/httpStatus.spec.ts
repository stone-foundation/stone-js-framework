import { z } from 'zod'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { httpCoreBlueprint, jsonHttpResponse } from '@stone-js/http-core'
import { defineRoutes, routerBlueprint } from '@stone-js/router'
import { ValidationError } from '../src/errors/ValidationError'
import { validationBlueprint } from '../src/options/ValidationBlueprint'
import { defineErrorHandler, defineStoneApp, type IncomingEvent } from '@stone-js/core'

const NewTask = z.object({ title: z.string().min(1) })

/** A real application: the kernel, the router, the HTTP error handler and the validation module. */
const bootApplication = async (extra: unknown[] = []): Promise<{ post: (body: unknown) => Promise<any> }> => {
  const Application = defineStoneApp({ name: 'ValidationStatus' }, [httpCoreBlueprint, routerBlueprint, validationBlueprint])

  const Routes = defineRoutes([
    [(event: IncomingEvent) => jsonHttpResponse({ created: event.getMetadataValue('validatedBody') }),
      { path: '/tasks', method: 'POST', name: 'tasks.create', validation: { body: NewTask } }]
  ])

  const app = await createTestApp({ modules: [Application, Routes, ...extra] as any, envFile: false })

  return {
    post: async (body) => await app.send(makeIncomingHttpEvent({
      method: 'POST', url: '/tasks', body: body as Record<string, unknown>, headers: { Accept: 'application/json' }
    }))
  }
}

describe('what a failed validation answers over HTTP', () => {
  it('answers 422 Unprocessable Entity by default, with no error handler of the application', async () => {
    const { post } = await bootApplication()

    const response = await post({ title: '' })

    expect(response.statusCode).toBe(422)
    // A 4xx names its stable code next to the message, so a client branches on `code` and not on the text.
    expect(response.json()).toEqual({ error: 'The given data failed validation.', code: 'VALIDATION_FAILED' })
  })

  it('still serves a valid body', async () => {
    const { post } = await bootApplication()

    const response = await post({ title: 'Write the tests' })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ created: { title: 'Write the tests' } })
  })

  it('lets an error handler of the application decide the status and the body instead', async () => {
    const ProblemJson = defineErrorHandler(
      (error: ValidationError) => ({
        statusCode: 400,
        content: { title: 'Invalid input', errors: error.toIssuesRecord() }
      }),
      { error: ['ValidationError'] }
    )
    const { post } = await bootApplication([ProblemJson])

    const response = await post({ title: '' })

    expect(response.statusCode).toBe(400)
    expect(response.json()).toEqual({ title: 'Invalid input', errors: { 'body.title': [expect.any(String)] } })
  })

  it('carries its status on the error itself, for any layer that reads one', () => {
    expect(new ValidationError('bad', { issues: [] }).statusCode).toBe(422)
  })
})
