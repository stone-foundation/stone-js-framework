import { readFileSync } from 'node:fs'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

/**
 * The contract gate: the OpenAPI document the application derives from its routes and schemas must
 * equal `specs/openapi.json`, the contract that is committed and reviewed.
 *
 * It fails when code and contract disagree, whichever one moved. Moved the code on purpose? Run
 * `npm run contract:update`, read the diff of `specs/openapi.json` in your pull request and commit
 * it with the spec that explains it. This test never rewrites the file.
 *
 * The check runs in the direction code to contract, because the contract is derived from the code
 * today. It catches drift. It does not prove the code is what the spec asks for (the acceptance
 * tests do), and it does not check that responses really match the schemas the contract names.
 */

const CONTRACT_FILE = new URL('../specs/openapi.json', import.meta.url)

/**
 * Make two documents comparable: sort object keys, and drop `servers`, which is the host that
 * answered the request and differs between a test, a local run and a deployment.
 */
function normalise (value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalise)
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => key !== 'servers')
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, child]) => [key, normalise(child)])
  )
}

describe('The public contract (specs/openapi.json)', () => {
  it('equals the contract derived from the running application', async () => {
    const app = await createTestApp()
    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/openapi.json' }))
    expect(response.statusCode).toBe(200)

    const committed = JSON.parse(readFileSync(CONTRACT_FILE, 'utf8')) as unknown

    expect(
      normalise(response.json()),
      'The code and specs/openapi.json disagree. If the change is intended, run `npm run contract:update` and commit the new file with the spec that explains it.'
    ).toEqual(normalise(committed))
  })
})
