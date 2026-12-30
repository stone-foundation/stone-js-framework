import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { ResolvedStarter, collectStarters, materializeStarter } from '../../src/create/StarterContract'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

/**
 * A starter package through the real `npm pack`, into the real scaffolder.
 *
 * `npm pack` never ships a `.gitignore`. The starter packages stage each one as `_gitignore` around
 * the pack (`scripts/stage-starter-gitignore.mjs`, run by `prepack` and `postpack`), and
 * `materializeStarter` renames it back. This builds a small starter package the way the official ones
 * are laid out, packs it with npm, installs the tarball (which is how `npm create @stone-js` gets it),
 * and scaffolds from what npm installed, so a break on either side of the contract fails here.
 */

const STAGING_SCRIPT = resolve(__dirname, '../../../scripts/stage-starter-gitignore.mjs')
const SERVICE_RULES = '# service\nnode_modules\ndist\n.stone\n.env\n'
const REACT_RULES = '# react\nnode_modules\ndist-ssr\n.stone\n'
const WEB_RULES = '# web app of the monorepo\n.next\n'

let sandbox: string
let packageDir: string

const put = (path: string, content: string): void => {
  mkdirSync(dirname(join(packageDir, path)), { recursive: true })
  writeFileSync(join(packageDir, path), content)
}

const npm = (args: string[], cwd: string): string =>
  execFileSync('npm', [...args, '--no-audit', '--no-fund', '--loglevel=error'], { cwd, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] })

/** Pack the fixture with its lifecycle scripts, install the tarball, and return where it landed. */
const packAndInstall = (): string => {
  npm(['pack', '--pack-destination', sandbox], packageDir)
  const prefix = join(sandbox, 'consumer')
  mkdirSync(prefix)
  writeFileSync(join(prefix, 'package.json'), '{ "name": "consumer", "private": true }')
  npm(['install', join(sandbox, 'starter-pack-1.0.0.tgz'), '--ignore-scripts', '--offline'], prefix)
  return join(prefix, 'node_modules', 'starter-pack')
}

/** Scaffold one starter of the installed package the way `stone init` does. */
const scaffold = async (installed: string, id: string): Promise<string> => {
  const dest = join(sandbox, `new-${id}`)
  const starters = await collectStarters([installed], { cwd: sandbox, output: { info: () => {} } })
  materializeStarter(starters.find((starter) => starter.value === id) as ResolvedStarter, dest)
  return dest
}

beforeEach(() => {
  sandbox = mkdtempSync(join(tmpdir(), 'stone-cli-packaging-'))
  packageDir = join(sandbox, 'starter-pack')
  mkdirSync(packageDir)

  put('package.json', JSON.stringify({
    name: 'starter-pack',
    version: '1.0.0',
    files: ['service', 'react', 'monorepo'],
    stone: {
      starters: [
        { value: 'service', path: 'service' },
        { value: 'react', path: 'react' },
        { value: 'monorepo', path: 'monorepo' }
      ]
    },
    scripts: {
      prepack: `node ${JSON.stringify(STAGING_SCRIPT)} stage`,
      postpack: `node ${JSON.stringify(STAGING_SCRIPT)} unstage`
    }
  }))

  for (const [name, rules] of [['service', SERVICE_RULES], ['react', REACT_RULES]]) {
    put(`${name}/package.json`, `{ "name": "${name}-app" }`)
    put(`${name}/.gitignore`, rules)
  }
  put('monorepo/package.json', '{ "name": "mono" }')
  put('monorepo/.gitignore', SERVICE_RULES)
  put('monorepo/apps/web/package.json', '{ "name": "web" }')
  put('monorepo/apps/web/.gitignore', WEB_RULES)
})

afterEach(() => {
  rmSync(sandbox, { recursive: true, force: true })
})

describe('a starter package packed by npm and scaffolded by the CLI', () => {
  it('scaffolds a service starter with the ignore rules its author wrote', async () => {
    const installed = packAndInstall()
    const dest = await scaffold(installed, 'service')

    expect(readFileSync(join(dest, '.gitignore'), 'utf-8')).toBe(SERVICE_RULES)
    expect(existsSync(join(dest, '_gitignore'))).toBe(false)
  })

  it('scaffolds a React starter with its own, different, ignore rules', async () => {
    const installed = packAndInstall()
    const dest = await scaffold(installed, 'react')

    expect(readFileSync(join(dest, '.gitignore'), 'utf-8')).toBe(REACT_RULES)
  })

  it('restores the nested ignore files of a monorepo starter', async () => {
    const installed = packAndInstall()
    const dest = await scaffold(installed, 'monorepo')

    expect(readFileSync(join(dest, '.gitignore'), 'utf-8')).toBe(SERVICE_RULES)
    expect(readFileSync(join(dest, 'apps', 'web', '.gitignore'), 'utf-8')).toBe(WEB_RULES)
  })

  it('leaves no staged copy in the package directory once the pack is done', () => {
    packAndInstall()

    for (const path of ['service/_gitignore', 'react/_gitignore', 'monorepo/_gitignore', 'monorepo/apps/web/_gitignore']) {
      expect(existsSync(join(packageDir, path))).toBe(false)
    }
    expect(readFileSync(join(packageDir, 'service', '.gitignore'), 'utf-8')).toBe(SERVICE_RULES)
  })
})
