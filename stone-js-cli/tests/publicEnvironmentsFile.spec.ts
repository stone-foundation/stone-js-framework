import vm from 'node:vm'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { IBlueprint } from '@stone-js/core'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { generatePublicEnvironmentsFile } from '../src/utils'

/**
 * The file `generatePublicEnvironmentsFile` writes is what the browser runs before the application:
 * it must give back, to the letter, the values that `.env.public` holds. The generated file is
 * evaluated here the way a browser would, not read as text.
 */
describe('the browser environment file', () => {
  let dir: string

  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'stone-public-env-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  /** Writes `.env.public` with `lines`, generates the file, and runs it: the `window.process.env` it leaves. */
  const publicEnvironment = (lines: string[]): Record<string, string> => {
    const path = join(dir, '.env.public')
    writeFileSync(path, lines.join('\n'))
    const blueprint = { get: () => ({ public: { default: { path, default: true } }, options: {} }) } as unknown as IBlueprint

    expect(generatePublicEnvironmentsFile(blueprint, dir)).toBe(true)

    const window: { process?: { env: Record<string, string> } } = {}
    vm.runInNewContext(readFileSync(join(dir, 'environments.js'), 'utf-8'), { window })
    return window.process?.env ?? {}
  }

  it('carries a plain value', () => {
    expect(publicEnvironment(['API_URL=https://api.example.org'])).toEqual({ API_URL: 'https://api.example.org' })
  })

  it('carries a value with an apostrophe, such as a name in French', () => {
    expect(publicEnvironment(['APP_TITLE="L\'équipe de nuit"'])).toEqual({ APP_TITLE: "L'équipe de nuit" })
  })

  it('carries a value with a line break (a double-quoted value spanning two lines)', () => {
    expect(publicEnvironment(['BANNER="first line\nsecond line"'])).toEqual({ BANNER: 'first line\nsecond line' })
  })

  it('carries a value with a backslash and a double quote, as written', () => {
    const env = publicEnvironment(["WIN_PATH='C:\\temp\\x'", 'MOTTO=\'say "hi"\''])

    expect(env.WIN_PATH).toBe('C:\\temp\\x')
    expect(env.MOTTO).toBe('say "hi"')
  })

  it('carries a value that closes a script element, which cannot end the file early', () => {
    expect(publicEnvironment(['NOTE="</script><script>alert(1)</script>"'])).toEqual({ NOTE: '</script><script>alert(1)</script>' })
  })

  it('leaves the environment of the page in place and adds to it', () => {
    const path = join(dir, '.env.public')
    writeFileSync(path, 'ADDED=yes')
    const blueprint = { get: () => ({ public: { default: { path, default: true } }, options: {} }) } as unknown as IBlueprint
    generatePublicEnvironmentsFile(blueprint, dir)

    const window = { process: { env: { EXISTING: 'kept' } } }
    vm.runInNewContext(readFileSync(join(dir, 'environments.js'), 'utf-8'), { window })

    expect(window.process.env).toEqual({ EXISTING: 'kept', ADDED: 'yes' })
  })
})
