import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { IBlueprint } from '@stone-js/core'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'

/** A stand-in for `process.exit`, which would end the test runner: the run stops where yargs asks to exit. */
class Exited extends Error {}

/**
 * yargs keeps the `process.exit` it finds when it is first loaded, so the stand-in is installed
 * before the adapter (and yargs with it) is imported, and only its behavior changes per run.
 */
const exit = vi.spyOn(process, 'exit').mockImplementation((() => { throw new Exited() }) as never)
const { NodeConsoleAdapter } = await import('../src/NodeConsoleAdapter')

/** A blueprint that answers every question with its default, so `stone.adapter.version` is "not set". */
const blueprint = (values: Record<string, unknown> = {}): IBlueprint => ({
  get: (key: string, fallback?: unknown) => values[key] ?? fallback ?? [],
  set: () => {}
}) as unknown as IBlueprint

/**
 * What `<script> --version` prints, with the real yargs and the real adapter: the process is
 * started with `script` as its entry, which is what a package's own `bin` is.
 */
async function versionPrintedBy (script: string, values: Record<string, unknown> = {}): Promise<string> {
  const argv = process.argv.slice()
  const printed: string[] = []

  process.argv.splice(0, process.argv.length, process.execPath, script, '--version')
  const log = vi.spyOn(console, 'log').mockImplementation((line: unknown) => { printed.push(String(line)) })

  try {
    await NodeConsoleAdapter.create(blueprint(values)).run()
  } catch (error) {
    if (!(error instanceof Exited)) { throw error }
  } finally {
    process.argv.splice(0, process.argv.length, ...argv)
    log.mockRestore()
    exit.mockClear()
  }

  return printed.join('\n').trim()
}

describe('--version of a command line', () => {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'stone-cli-version-')))
  const project = join(directory, 'project')

  beforeAll(() => {
    mkdirSync(join(project, 'bin'), { recursive: true })
    writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'my-cli', version: '7.3.1' }))
    writeFileSync(join(project, 'bin', 'cli.mjs'), '')
  })

  afterAll(() => { rmSync(directory, { recursive: true, force: true }) })

  it('is the version of the package that asks, read from its package.json', async () => {
    expect(await versionPrintedBy(join(project, 'bin', 'cli.mjs'))).toBe('7.3.1')
  })

  it('follows the package.json when the version changes, not a number written in the adapter', async () => {
    writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'my-cli', version: '12.0.0-beta.4' }))

    expect(await versionPrintedBy(join(project, 'bin', 'cli.mjs'))).toBe('12.0.0-beta.4')
  })

  it('is the version of the package a symlink to the script points into, as `node_modules/.bin` does', async () => {
    writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'my-cli', version: '7.3.1' }))
    mkdirSync(join(directory, '.bin'))
    symlinkSync(join(project, 'bin', 'cli.mjs'), join(directory, '.bin', 'my-cli'))

    expect(await versionPrintedBy(join(directory, '.bin', 'my-cli'))).toBe('7.3.1')
  })

  it('goes up from the script to the nearest package.json that has a version', async () => {
    mkdirSync(join(project, 'src', 'deep'), { recursive: true })
    writeFileSync(join(project, 'src', 'package.json'), JSON.stringify({ type: 'module' }))
    writeFileSync(join(project, 'src', 'deep', 'cli.mjs'), '')

    expect(await versionPrintedBy(join(project, 'src', 'deep', 'cli.mjs'))).toBe('7.3.1')
  })

  it('is what the application says when it sets stone.adapter.version', async () => {
    expect(await versionPrintedBy(join(project, 'bin', 'cli.mjs'), { 'stone.adapter.version': '2.0.0-app' })).toBe('2.0.0-app')
  })

  it('says it does not know, rather than a number that is wrong, when there is no package.json', async () => {
    const orphan = mkdtempSync(join(tmpdir(), 'stone-cli-orphan-'))
    writeFileSync(join(orphan, 'cli.mjs'), '')

    try {
      expect(await versionPrintedBy(join(orphan, 'cli.mjs'))).toBe('unknown')
    } finally {
      rmSync(orphan, { recursive: true, force: true })
    }
  })
})
