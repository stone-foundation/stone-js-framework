import { tmpdir } from 'node:os'
import { LocalFileSystem } from '@stone-js/filesystem'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

/**
 * A disk that cannot sign is a mistake in the deployment, not in the request: the answer is a 5xx.
 * The default disk is replaced by the real local disk of `@stone-js/filesystem`, which has no signed
 * URLs, through `bindings`.
 */
describe('POST /uploads/sign on a disk that cannot sign', () => {
  it('answers 500, not 400', async () => {
    const app = await createTestApp({ bindings: { fileSystem: LocalFileSystem.create({ root: tmpdir() }) } })

    const response = await app.send(makeIncomingHttpEvent({
      method: 'POST',
      url: '/uploads/sign',
      headers: { 'content-type': 'application/json' },
      body: { contentType: 'video/mp4', size: 11 }
    }))

    expect(response.statusCode).toBe(500)
    expect(response.json()).toEqual({ error: 'Internal Server Error' })
  })
})
