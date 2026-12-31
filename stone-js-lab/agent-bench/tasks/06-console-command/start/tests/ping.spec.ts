import { execFileSync } from 'node:child_process'

describe('the built application', () => {
  it('answers the ping command', () => {
    execFileSync('npm', ['run', 'build'], { cwd: process.cwd(), stdio: 'pipe' })

    const output = execFileSync('node', ['dist/server.mjs', 'ping'], { cwd: process.cwd(), encoding: 'utf8' })

    expect(output).toContain('pong')
  }, 120_000)
})
