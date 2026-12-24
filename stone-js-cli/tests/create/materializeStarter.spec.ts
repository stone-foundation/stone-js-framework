import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { CliError } from '../../src/errors/CliError'
import { materializeStarter } from '../../src/create/StarterContract'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

/**
 * Scaffolding a starter, against real directories.
 *
 * `npm pack` never ships a `.gitignore`, so a starter package carries it as `_gitignore` (staged by
 * the package's `prepack`) and the scaffolder gives it its name back. These tests build the starter
 * the way the tarball lays it out and read what a developer finds in the new project.
 */

let sandbox: string
let source: string
let dest: string

const put = (root: string, path: string, content: string): void => {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), content)
}

const read = (path: string): string => readFileSync(join(dest, path), 'utf-8')

beforeEach(() => {
  sandbox = mkdtempSync(join(tmpdir(), 'stone-cli-starter-'))
  source = join(sandbox, 'package', 'basic-service-declarative')
  dest = join(sandbox, 'my-app')
  put(source, 'package.json', '{ "name": "my-app" }')
})

afterEach(() => {
  rmSync(sandbox, { recursive: true, force: true })
})

const starter = (): Parameters<typeof materializeStarter>[0] =>
  ({ value: 'basic-service-declarative', provider: '@stone-js/starters', dir: join(sandbox, 'package'), path: 'basic-service-declarative' })

describe('materializeStarter and the ignore file', () => {
  it('gives the packed `_gitignore` its real name back', () => {
    put(source, '_gitignore', 'node_modules\ndist\n.stone\n')

    materializeStarter(starter(), dest)

    expect(read('.gitignore')).toBe('node_modules\ndist\n.stone\n')
    expect(existsSync(join(dest, '_gitignore'))).toBe(false)
  })

  it('restores the nested ones in place, as a monorepo starter has them', () => {
    put(source, '_gitignore', 'root-rules\n')
    put(source, 'apps/web/_gitignore', 'web-rules\n')
    put(source, 'apps/mobile/_gitignore', 'mobile-rules\n')
    put(source, 'apps/web/src/index.ts', 'export {}\n')

    materializeStarter(starter(), dest)

    expect(read('.gitignore')).toBe('root-rules\n')
    expect(read('apps/web/.gitignore')).toBe('web-rules\n')
    expect(read('apps/mobile/.gitignore')).toBe('mobile-rules\n')
    expect(existsSync(join(dest, 'apps', 'web', '_gitignore'))).toBe(false)
    expect(read('apps/web/src/index.ts')).toBe('export {}\n')
  })

  it('writes a safe default when the starter carries no ignore file at all', () => {
    materializeStarter(starter(), dest)

    const rules = read('.gitignore').split('\n')
    for (const rule of ['node_modules', 'dist', '.stone', '.env', 'coverage', 'logs']) {
      expect(rules).toContain(rule)
    }
  })

  it('writes the default for the project root only, not for each nested package', () => {
    put(source, 'apps/web/src/index.ts', 'export {}\n')

    materializeStarter(starter(), dest)

    expect(existsSync(join(dest, '.gitignore'))).toBe(true)
    expect(existsSync(join(dest, 'apps', 'web', '.gitignore'))).toBe(false)
  })

  it('keeps the real `.gitignore` of a starter linked from git or a local folder', () => {
    put(source, '.gitignore', 'author-rules\n')

    materializeStarter(starter(), dest)

    expect(read('.gitignore')).toBe('author-rules\n')
  })

  it('prefers the real `.gitignore` when a starter carries both, and drops the staged copy', () => {
    put(source, '.gitignore', 'author-rules\n')
    put(source, '_gitignore', 'staged-rules\n')

    materializeStarter(starter(), dest)

    expect(read('.gitignore')).toBe('author-rules\n')
    expect(existsSync(join(dest, '_gitignore'))).toBe(false)
  })

  it('leaves alone a `_gitignore` that belongs to a dependency or to git itself', () => {
    put(source, '_gitignore', 'node_modules\n')
    put(source, 'node_modules/some-package/_gitignore', 'theirs\n')
    put(source, '.git/_gitignore', 'git-internal\n')

    materializeStarter(starter(), dest)

    expect(read('node_modules/some-package/_gitignore')).toBe('theirs\n')
    expect(read('.git/_gitignore')).toBe('git-internal\n')
  })

  it('still fails when the starter path does not exist', () => {
    expect(() => materializeStarter({ ...starter(), path: 'missing' }, dest)).toThrow(CliError)
  })
})
