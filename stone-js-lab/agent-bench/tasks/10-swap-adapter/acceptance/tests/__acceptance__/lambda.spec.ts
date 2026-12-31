import { createHash } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

const sha256 = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex')

/** The answer of the built bundle to a GET, called the way Lambda calls it. */
const invoke = (path: string): any => {
  const outcome = spawnSync('node', ['tests/__acceptance__/invoke-lambda.mjs', 'dist/server.mjs', path], {
    cwd: process.cwd(),
    encoding: 'utf8',
    timeout: 60_000
  })
  const line = outcome.stdout.split('\n').find((candidate) => candidate.startsWith('RESULT:'))
  if (line === undefined) throw new Error(`The bundle gave no answer. stdout: ${outcome.stdout.slice(-500)} stderr: ${outcome.stderr.slice(-500)}`)
  return JSON.parse(line.slice('RESULT:'.length))
}

describe('the application as a Lambda function', () => {
  beforeAll(() => {
    execFileSync('npm', ['run', 'build'], { cwd: process.cwd(), stdio: 'pipe' })
  }, 120_000)

  it('answers an API Gateway request through the stone export', () => {
    const answer = invoke('/Ada')

    expect(answer.statusCode).toBe(200)
    expect(JSON.parse(answer.body)).toMatchObject({ message: expect.stringContaining('Ada') })
  })

  it('answers the root as well', () => {
    expect(invoke('/').statusCode).toBe(200)
  })

  it('still answers in memory, as the tests always did', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/Ada' }))

    expect(response.statusCode).toBe(200)
  })

  it('leaves the handlers and the services as they were', () => {
    expect(sha256('app/handlers/WelcomeEventHandler.ts')).toBe('93f1dba965bae877c3dcaf6eb24041ee4e1fb92b9fad941c9b1566a1bb4e86f1')
    expect(sha256('app/services/WelcomeService.ts')).toBe('72b3a62c16073b7a1f5b0adb4a015a487b04cd859f4e8bd111bffebb711dd584')
  })
})
