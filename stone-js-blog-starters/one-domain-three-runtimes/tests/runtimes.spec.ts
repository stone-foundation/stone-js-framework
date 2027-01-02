import { describe, expect, it } from 'vitest'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { FETCH_PLATFORM } from '@stone-js/fetch-adapter'
import { NODE_HTTP_PLATFORM } from '@stone-js/node-http-adapter'
import { AWS_LAMBDA_HTTP_PLATFORM } from '@stone-js/aws-lambda-http-adapter'

/**
 * The same test, on every runtime: the suite of the article.
 *
 * `createTestApp({ platform })` boots the real app in memory, with no port, as that context, with that
 * platform's response contract. It hands the kernel a ready event, so it shows that the controller
 * behaves the same under each platform's configuration. It does not replay the raw event a platform
 * sends: that is tests/contexts.spec.ts.
 */
describe.each([NODE_HTTP_PLATFORM, AWS_LAMBDA_HTTP_PLATFORM, FETCH_PLATFORM])('on %s', (platform) => {
  it('serves a task', async () => {
    const app = await createTestApp({ platform })
    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/tasks/42' }))

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ id: '42', done: false })
  })
})
