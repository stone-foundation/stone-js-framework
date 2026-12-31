// @vitest-environment node
import { cleanup, createCliProject, runCli } from './cliProject'

/**
 * `stone <command>` hands a command the application declares to the application's own console, a
 * process the CLI builds and starts. What the user sees is what both programs print, in order, so
 * these run the real CLI, on a project in a throwaway directory, with a console of its own.
 */

/** The console the fixture "builds": it reports the arguments it was started with. */
const CONSOLE = `
  mkdirSync(join(process.cwd(), '.stone'), { recursive: true })
  writeFileSync(join(process.cwd(), '.stone', 'console.mjs'), 'console.log("APP-CONSOLE " + JSON.stringify(process.argv.slice(2)))', 'utf-8')
`

const app = { 'app/Application.js': 'export default {}\n' }

afterEach(cleanup)

describe('stone, running a command of the application', () => {
  it('hands the application its own `--help`, not the help of the CLI', async () => {
    const project = createCliProject({ console: CONSOLE }, app)

    const outcome = await runCli(project, ['deploy', '--help'])

    expect(outcome.output).toContain('APP-CONSOLE ["deploy","--help"]')
    expect(outcome.output).not.toContain('stone build [target]')
    expect(outcome.code).toBe(0)
  })

  it('hands it every argument it was given, in order', async () => {
    const project = createCliProject({ console: CONSOLE }, app)

    const outcome = await runCli(project, ['deploy', 'staging', '--force', '--region', 'eu'])

    expect(outcome.output).toContain('APP-CONSOLE ["deploy","staging","--force","--region","eu"]')
  })

  it.each([['build'], ['init'], ['list']])('still prints the help of its own command, `%s`', async (command) => {
    const project = createCliProject({ console: CONSOLE }, app)

    const outcome = await runCli(project, [command, '--help'])

    expect(outcome.output).toContain(`stone ${command}`)
    expect(outcome.output).not.toContain('APP-CONSOLE')
  })

  it('still prints the help of the CLI for `stone --help`', async () => {
    const project = createCliProject({ console: CONSOLE }, app)

    const outcome = await runCli(project, ['--help'])

    expect(outcome.output).toContain('stone build [target]')
    expect(outcome.output).not.toContain('APP-CONSOLE')
  })
})
