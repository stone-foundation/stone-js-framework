import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { publishAppContext } from '../../src/browser'

/**
 * The browser half of `publishAppContext`.
 *
 * The CLI plugin injects a hook that calls it into every entry the build generates, a browser's included,
 * and a page has no project to write to. It must answer like the real one and leave everything alone.
 */
describe('publishAppContext in a browser', () => {
  let directory: string

  beforeEach(() => { directory = mkdtempSync(join(tmpdir(), 'mcp-dev-stub-')) })

  afterEach(() => rmSync(directory, { recursive: true, force: true }))

  it('writes nothing, in the directory it is given or in any other', () => {
    publishAppContext({ get: () => undefined } as never, directory)

    expect(readdirSync(directory)).toEqual([])
    expect(existsSync(join(directory, '.stone'))).toBe(false)
  })

  it('answers with the path of no file, because it wrote none', () => {
    expect(publishAppContext({ get: () => undefined } as never, directory)).toBe('')
  })

  it('never reads the blueprint it is handed', () => {
    const blueprint = { get: () => { throw new Error('the page has nothing to say about its configuration') } }

    expect(() => publishAppContext(blueprint as never)).not.toThrow()
  })
})
