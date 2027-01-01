/**
 * `api-report.mjs`, run on a small repository built for the purpose.
 *
 * The gate is only as good as what it classifies and what it notices. So this builds a repository of
 * two packages (a built `dist`, a `src`, a README, a snippet of the site, a starter), runs the script
 * on it the way CI does, and asks the two questions that matter: in which tier did each name land,
 * and does the check fail when what is promised about a name changes. Nothing here mocks the script:
 * the answers are in the reports it writes.
 *
 * Run it with `pnpm run test:scripts`.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, before, describe, it } from 'node:test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, existsSync } from 'node:fs'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'api-report.mjs')

let repo

/** Writes a file under the fixture repository, creating the folders it needs. */
function put (path, content) {
  mkdirSync(dirname(join(repo, path)), { recursive: true })
  writeFileSync(join(repo, path), content)
}

/** Runs the script in the fixture repository. */
function run (...args) {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: repo, encoding: 'utf-8' })

  return { code: result.status, out: result.stdout, err: result.stderr }
}

/** The tier recorded for each name of a report: `{ name: 'api' | 'spi' | 'internal' }`. */
function tiers (file) {
  const lines = readFileSync(join(repo, 'api', file), 'utf-8').split('\n').filter(Boolean)

  return Object.fromEntries(lines.map((line) => {
    const [tier, , name] = line.split(/\s+/)
    return [name, tier.slice(1, -1)]
  }))
}

const ALPHA_TYPES = `
export interface Documented { ok: boolean }
export interface Needed { id: string }
export interface Unrelated { id: string }
export interface CacheConfig { store: Needed }
export declare const cacheBlueprint: object
export declare const helperConfig: () => object
export declare function defineThing (value: object): object
export declare class BrokenError extends Error {}
export declare class UsedByBeta {}
export declare class OnlyInTests {}
export declare class Plain {}
export declare class OnlyInChangelog {}
export declare const Deco: () => ClassDecorator
export declare const adapters: string[]
export declare const hash: (value: string) => string
export declare const Service: object
export declare const WithPromise: (option: Needed) => Promise<Plain>
export interface Promised { member: Unrelated2 }
export interface Unrelated2 { id: string }
`

describe('api-report', () => {
  before(() => {
    repo = mkdtempSync(join(tmpdir(), 'api-report-'))

    spawnSync('git', ['init', '-q'], { cwd: repo })

    put('stone-js-alpha/package.json', JSON.stringify({
      name: '@stone-js/alpha',
      exports: {
        '.': { types: './dist/index.d.ts', default: './dist/index.js' },
        './cli': { types: './dist/cli.d.ts', default: './dist/cli.js' },
        './schema.json': './schema.json'
      }
    }))
    put('stone-js-alpha/src/index.ts', 'export {}\n')
    put('stone-js-alpha/dist/index.d.ts', ALPHA_TYPES)
    put('stone-js-alpha/dist/cli.d.ts', 'export declare const cliHelper: () => void\nexport declare const documentedHelper: () => void\ndeclare const plugin: object\nexport default plugin\n')
    put('stone-js-beta/package.json', JSON.stringify({ name: '@stone-js/beta', types: './dist/index.d.ts' }))
    put('stone-js-beta/src/index.ts', "import { UsedByBeta, type Plain } from '@stone-js/alpha'\nexport const x = [UsedByBeta, undefined as unknown as Plain]\n")
    put('stone-js-beta/tests/index.spec.ts', "import { OnlyInTests } from '@stone-js/alpha'\nexport const y = OnlyInTests\n")
    put('stone-js-beta/dist/index.d.ts', 'export declare const betaOnly: number\n')

    // What cites a name: a snippet of the site, a README (code spans and fences, not sentences), a
    // starter. `Service` is only a word in a sentence, `adapters` is a plain word never imported.
    put('stone-js-website/content/docs/snippets/x.txt', "=== c01 ===\nimport { Documented, hash, documentedHelper } from '@stone-js/alpha'\n")
    put('stone-js-alpha/README.md', 'A Service is a word here.\n\nThe Service class and the adapters list are described in prose only.\n\n```ts\nconst use = `Promised`\n```\n')
    put('stone-js-starters/one/app.ts', 'export const adapters = 1\n')
    // A changelog names everything a release touched, and cites nothing: it is outside the corpus.
    put('stone-js-starters/CHANGELOG.md', '- fix: `OnlyInChangelog`\n')
    // The TypeDoc output of a package is tracked and cites everything, and is outside the corpus.
    put('stone-js-alpha/docs/api.ts', "import { Unrelated } from '@stone-js/alpha'\n")

    // Symlinks the way the workspace has them, so a declaration of one package can name another.
    mkdirSync(join(repo, 'node_modules', '@stone-js'), { recursive: true })
    symlinkSync(join(repo, 'stone-js-alpha'), join(repo, 'node_modules', '@stone-js', 'alpha'))

    spawnSync('git', ['add', '-A'], { cwd: repo })
  })

  after(() => rmSync(repo, { recursive: true, force: true }))

  it('writes one report per package and one per subpath that has types', () => {
    const { code, out } = run()

    assert.equal(code, 0, out)
    assert.ok(existsSync(join(repo, 'api', 'alpha.api.txt')))
    assert.ok(existsSync(join(repo, 'api', 'alpha.cli.api.txt')))
    assert.ok(existsSync(join(repo, 'api', 'beta.api.txt')))
    assert.ok(!existsSync(join(repo, 'api', 'alpha.schema.json.api.txt')), 'a subpath that is only JSON has no names to list')
  })

  it('puts a name cited by the documentation in `api`, and reads the identifiers of code only', () => {
    const alpha = tiers('alpha.api.txt')

    assert.equal(alpha.Documented, 'api', 'cited in a snippet of the site')
    assert.equal(alpha.Promised, 'api', 'cited in a code span of a README')
    assert.equal(alpha.Service, 'internal', 'a word in a sentence of a README is not a citation')
    assert.equal(alpha.Unrelated, 'internal', 'the TypeDoc output of a package is not read')
    assert.equal(alpha.OnlyInChangelog, 'internal', 'a changelog lists what changed, it does not cite what to use')
  })

  it('counts a plain lowercase word only when it is imported from a @stone-js package', () => {
    const alpha = tiers('alpha.api.txt')

    assert.equal(alpha.hash, 'api', 'imported in a snippet')
    assert.equal(alpha.adapters, 'internal', 'written in a starter and in prose, never imported')
  })

  it('puts in `api` what an application writes by design, whatever the corpus says', () => {
    const alpha = tiers('alpha.api.txt')

    assert.equal(alpha.defineThing, 'api', 'a define helper')
    assert.equal(alpha.BrokenError, 'api', 'an error class: its name is a handler key')
    assert.equal(alpha.CacheConfig, 'api', 'the shape of a configuration key')
    assert.equal(alpha.cacheBlueprint, 'api', 'a module blueprint')
    assert.equal(alpha.Deco, 'api', 'a decorator')
    assert.equal(alpha.helperConfig, 'internal', 'a function that merely ends in `Config` is not the shape of a key')
  })

  it('puts in `spi` what another package imports from `src`, and what a promised name needs to be written', () => {
    const alpha = tiers('alpha.api.txt')

    assert.equal(alpha.UsedByBeta, 'spi', 'imported by another package')
    assert.equal(alpha.Plain, 'spi', 'a type import of another package counts too, and so does the return type of a promised value')
    assert.equal(alpha.OnlyInTests, 'internal', 'a test importing a name says nothing about what the package offers')
    assert.equal(alpha.Needed, 'spi', 'a member of a promised interface')
    assert.equal(alpha.Unrelated2, 'spi', 'a member of a promised interface')
    assert.equal(alpha.Unrelated, 'internal', 'nothing that is promised mentions it')
  })

  it('keeps the plugin of a subpath in `api` and the rest of its names by the same rule', () => {
    const cli = tiers('alpha.cli.api.txt')

    assert.equal(cli.default, 'api')
    assert.equal(cli.documentedHelper, 'api')
    assert.equal(cli.cliHelper, 'internal')
  })

  it('passes when nothing moved, and the report it wrote is stable', () => {
    const first = readFileSync(join(repo, 'api', 'alpha.api.txt'), 'utf-8')

    assert.equal(run('--check').code, 0)
    assert.equal(run().code, 0)
    assert.equal(readFileSync(join(repo, 'api', 'alpha.api.txt'), 'utf-8'), first)
    assert.match(first, /^\[api\] {6}/)
  })

  it('fails when a name moves from a tier to another, naming it', () => {
    put('stone-js-website/content/docs/snippets/y.txt', "=== c02 ===\nimport { Unrelated } from '@stone-js/alpha'\n")

    const { code, err } = run('--check')

    assert.equal(code, 1)
    assert.match(err, /Unrelated moves from \[internal\] to \[api\]/)

    rmSync(join(repo, 'stone-js-website/content/docs/snippets/y.txt'))
    assert.equal(run('--check').code, 0, 'back where it was')
  })

  it('fails when a name appears, without a line to review', () => {
    const original = readFileSync(join(repo, 'stone-js-alpha/dist/index.d.ts'), 'utf-8')

    put('stone-js-alpha/dist/index.d.ts', `${original}\nexport declare const Brand: number\n`)

    const { code, err } = run('--check')

    assert.equal(code, 1)
    assert.match(err, /new, internal const Brand/)

    put('stone-js-alpha/dist/index.d.ts', original)
  })

  it('fails when a name disappears, and when a subpath has no report', () => {
    const original = readFileSync(join(repo, 'stone-js-alpha/dist/cli.d.ts'), 'utf-8')

    put('stone-js-alpha/dist/cli.d.ts', original.replace('export declare const cliHelper: () => void\n', ''))
    assert.match(run('--check').err, /removed, internal const cliHelper/)
    put('stone-js-alpha/dist/cli.d.ts', original)

    rmSync(join(repo, 'api', 'alpha.cli.api.txt'))
    assert.match(run('--check').err, /"\.\/cli": no committed report/)
    run()
    assert.equal(run('--check').code, 0)
  })

  it('fails on a report whose package or subpath is gone, and removes it when it writes', () => {
    writeFileSync(join(repo, 'api', 'gone.api.txt'), '[api]      class     Gone\n')

    assert.match(run('--check').err, /gone\.api\.txt: a report for a package or a subpath that no longer exists/)
    assert.match(run().out, /1 stale one\(s\) removed/)
    assert.ok(!existsSync(join(repo, 'api', 'gone.api.txt')))
  })

  it('refuses a subpath that `exports` declares and the build did not produce', () => {
    const manifest = JSON.parse(readFileSync(join(repo, 'stone-js-alpha/package.json'), 'utf-8'))

    manifest.exports['./late'] = { types: './dist/late.d.ts', default: './dist/late.js' }
    put('stone-js-alpha/package.json', JSON.stringify(manifest))

    const { code, err } = run('--check')

    assert.equal(code, 1)
    assert.match(err, /declared in an `exports` map, and not built/)
  })
})
