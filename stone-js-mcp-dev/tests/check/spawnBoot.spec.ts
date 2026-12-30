import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { McpDevError } from '../../src/errors/McpDevError'
import { checkEntrySource, spawnBoot } from '../../src/check/spawnBoot'
import { makeProject, removeProjects } from './support/project'

const run = promisify(execFile)

/** A real entry file: what the child process runs, in place of the generated one. */
const entryIn = (root: string, source: string): { entry: string, outcome: string } => {
  mkdirSync(join(root, '.stone'), { recursive: true })
  writeFileSync(join(root, '.stone', 'entry.mjs'), source)
  return { entry: join(root, '.stone', 'entry.mjs'), outcome: join(root, '.stone', 'outcome.json') }
}

afterEach(removeProjects)

describe('spawnBoot', () => {
  it('runs the entry in a process of its own and returns what it wrote', async () => {
    const root = makeProject({})
    const { entry, outcome } = entryIn(root, "import { writeFileSync } from 'node:fs'\nwriteFileSync(process.argv[2], JSON.stringify({ complete: true, context: { pid: process.pid, cwd: process.cwd() } }))\n")

    const snapshot: any = await spawnBoot(entry, outcome, root)

    expect(snapshot.complete).toBe(true)
    expect(snapshot.context.pid).not.toBe(process.pid)
    expect(snapshot.context.cwd).toContain(root.split('/').pop())
  })

  it('does not trust an outcome left by an earlier run', async () => {
    const root = makeProject({})
    const { entry, outcome } = entryIn(root, 'process.exit(0)\n')
    writeFileSync(outcome, JSON.stringify({ complete: true }))

    await expect(spawnBoot(entry, outcome, root)).rejects.toThrow('exited with code 0 before it reported anything')
    expect(existsSync(outcome)).toBe(false)
  })

  it('says how the process ended, and what to do, when it dies before it reports', async () => {
    const root = makeProject({})
    const { entry, outcome } = entryIn(root, 'process.exit(7)\n')

    const error: McpDevError = await spawnBoot(entry, outcome, root).catch((caught) => caught)

    expect(error).toBeInstanceOf(McpDevError)
    expect(error.code).toBe('STONE_CHECK_COULD_NOT_RUN')
    expect(error.message).toBe('The process that assembles the application exited with code 7 before it reported anything.')
    expect((error.metadata as any).fix).toContain(`node ${entry}`)
  })

  it('says which signal stopped it', async () => {
    const root = makeProject({})
    const { entry, outcome } = entryIn(root, "process.kill(process.pid, 'SIGKILL')\n")

    await expect(spawnBoot(entry, outcome, root)).rejects.toThrow('was stopped by SIGKILL before it reported anything')
  })

  it('says it could not start when the process cannot be spawned', async () => {
    const root = makeProject({})
    const { entry, outcome } = entryIn(root, 'process.exit(0)\n')

    await expect(spawnBoot(entry, outcome, join(root, 'no-such-directory'))).rejects.toThrow('could not start')
  })

  it('refuses a result that is not JSON', async () => {
    const root = makeProject({})
    const { entry, outcome } = entryIn(root, "import { writeFileSync } from 'node:fs'\nwriteFileSync(process.argv[2], 'not json')\n")

    const error: McpDevError = await spawnBoot(entry, outcome, root).catch((caught) => caught)

    expect(error.message).toBe('The process that assembles the application wrote a result that is not JSON.')
    expect((error.metadata as any).fix).toContain('Run `stone check` again')
  })
})

describe('the entry the check generates', () => {
  it('imports the application\'s own framework and the checker, and carries the two markers every entry carries', () => {
    const source = checkEntrySource()

    expect(source).toContain("import { stoneApp } from '@stone-js/core'")
    expect(source).toContain("import { bootForCheck } from '@stone-js/mcp-dev'")
    expect(source).toContain("import('./modules.mjs')")
    expect(source).toContain('// %concat%')
    expect(source).toContain('// %blueprint%')
  })

  it('is valid JavaScript', async () => {
    const root = makeProject({})
    entryIn(root, checkEntrySource())

    await expect(run(process.execPath, ['--check', join(root, '.stone', 'entry.mjs')])).resolves.toBeDefined()
  })
})

const built = existsSync(new URL('../../dist/index.js', import.meta.url))

describe.skipIf(!built)('stdout belongs to the report', () => {
  it('keeps everything the application prints while it is assembled off stdout', async () => {
    const root = makeProject({})
    const { entry, outcome } = entryIn(root, [
      "import { writeFileSync } from 'node:fs'",
      "console.log('NOISE FROM THE APPLICATION')",
      "process.stdout.write('MORE NOISE\\n')",
      'writeFileSync(process.argv[2], JSON.stringify({ complete: true }))'
    ].join('\n'))
    const driver = join(root, 'driver.mjs')
    const dist = new URL('../../dist/index.js', import.meta.url).href

    writeFileSync(driver, [
      `import { spawnBoot } from ${JSON.stringify(dist)}`,
      `await spawnBoot(${JSON.stringify(entry)}, ${JSON.stringify(outcome)}, ${JSON.stringify(root)})`,
      "process.stdout.write('THE REPORT\\n')"
    ].join('\n'))

    const { stdout, stderr } = await run(process.execPath, [driver])

    expect(stdout).toBe('THE REPORT\n')
    expect(stderr).toContain('NOISE FROM THE APPLICATION')
    expect(stderr).toContain('MORE NOISE')
  })
})
