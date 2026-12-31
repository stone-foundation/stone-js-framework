import { spawnSync } from 'node:child_process'
import { execFileSync } from 'node:child_process'

const run = (...args: string[]): { status: number | null, lines: string[] } => {
  const outcome = spawnSync('node', ['dist/server.mjs', ...args], { cwd: process.cwd(), encoding: 'utf8' })
  return { status: outcome.status, lines: outcome.stdout.split('\n').map((line) => line.trim()) }
}

describe('the greet command of the built application', () => {
  beforeAll(() => {
    execFileSync('npm', ['run', 'build'], { cwd: process.cwd(), stdio: 'pipe' })
  }, 120_000)

  it('greets the world by default', () => {
    const outcome = run('greet')

    expect(outcome.status).toBe(0)
    expect(outcome.lines).toContain('Hello World!')
  })

  it('greets the name it is given', () => {
    const outcome = run('greet', '--name', 'Ada')

    expect(outcome.status).toBe(0)
    expect(outcome.lines).toContain('Hello Ada!')
  })

  it('shouts with --shout', () => {
    const outcome = run('greet', '--name', 'Ada', '--shout')

    expect(outcome.status).toBe(0)
    expect(outcome.lines).toContain('HELLO ADA!')
    expect(outcome.lines).not.toContain('Hello Ada!')
  })

  it('does not break the commands that exist', () => {
    expect(run('ping').lines).toContain('pong')
  })
})
