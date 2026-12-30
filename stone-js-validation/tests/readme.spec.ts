import { z } from 'zod'
import { validationBlueprint } from '../src/options/ValidationBlueprint'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { defineErrorHandler, StoneApp } from '@stone-js/core'
import { httpCoreBlueprint, jsonHttpResponse } from '@stone-js/http-core'
import { EventHandler, Post, Routing, routerBlueprint } from '@stone-js/router'

/**
 * The usage example of the README, written as the README writes it (typed where the README leaves
 * the types out), in an application that enables the module the way the README says to.
 */
const NewTask = z.object({ title: z.string().min(1).max(120) })

@EventHandler('/tasks')
class TaskController {
  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Post('/', { validation: NewTask })
  create (event: any): unknown { return event.getMetadataValue('validatedBody') }
}

@Routing()
@StoneApp({ name: 'readme' })
class Application {}

const Refusal = defineErrorHandler(
  (error: any) => jsonHttpResponse({ issues: error.issues }, 422),
  { error: 'ValidationError' }
)

describe('the README usage example', () => {
  const send = async (body: Record<string, unknown>): Promise<any> => {
    const app = await createTestApp({ envFile: false, modules: [Application, TaskController, httpCoreBlueprint, routerBlueprint, validationBlueprint, Refusal] as any })
    return await app.send(makeIncomingHttpEvent({ method: 'POST', url: '/tasks', body }))
  }

  it('hands the handler what the schema produced', async () => {
    const response = await send({ title: 'write the README', unknown: 'dropped by the schema' })

    expect(response.statusCode).not.toBe(422)
    expect(response.content).toEqual({ title: 'write the README' })
  })

  it('refuses a malformed body before the handler runs', async () => {
    expect((await send({ title: '' })).statusCode).toBe(422)
    expect((await send({})).statusCode).toBe(422)
  })
})
