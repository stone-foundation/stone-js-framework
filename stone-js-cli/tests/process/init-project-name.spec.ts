// @vitest-environment node
import os from 'node:os'
import path from 'node:path'
import { cleanup, createEmptyDirectory, runCli } from './cliProject'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'

/**
 * `stone init my-shop` creates a project called `my-shop`: the directory, and the name in its
 * `package.json`. The starter is a template, and its own name (`acme-starter` here, `basic-service-declarative`
 * for the official ones) is not the name of the project made from it.
 *
 * These run the real CLI on a real starter in a throwaway directory. Only the package manager is a
 * stand-in, so nothing is downloaded: the install is not what is asked here.
 */

const put = (root: string, file: string, content: string): void => {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
  writeFileSync(path.join(root, file), content, 'utf-8')
}

/** A starter pack, as an npm package declares one, with a single starter in it. */
const starterPack = (): string => {
  const pack = mkdtempSync(path.join(os.tmpdir(), 'stone-cli-pack-'))
  put(pack, 'package.json', JSON.stringify({
    name: '@acme/starters',
    version: '1.0.0',
    stone: { starters: [{ value: 'acme-starter', title: 'Acme', path: 'acme-starter' }] }
  }))
  put(pack, 'acme-starter/package.json', JSON.stringify({
    name: 'acme-starter',
    version: '1.0.0',
    private: true,
    scripts: { dev: 'stone dev', test: 'vitest run', 'test:cvg': 'vitest run --coverage' }
  }))
  put(pack, 'acme-starter/app/Application.ts', 'export default {}\n')
  put(pack, 'acme-starter/vitest.config.ts', 'export default {}\n')
  return pack
}

/** A `bin` directory whose `npm` installs nothing and succeeds, for the install step. */
const standInPackageManager = (): string => {
  const bin = mkdtempSync(path.join(os.tmpdir(), 'stone-cli-bin-'))
  put(bin, 'npm', '#!/bin/sh\nexit 0\n')
  chmodSync(path.join(bin, 'npm'), 0o755)
  return bin
}

const init = async (name: string): Promise<{ output: string, manifest: Record<string, unknown>, code: number | null }> => {
  const cwd = createEmptyDirectory()
  const saved = { ...process.env }

  process.env.PATH = `${standInPackageManager()}${path.delimiter}${process.env.PATH ?? ''}`
  Object.assign(process.env, {
    GIT_AUTHOR_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'Test',
    GIT_COMMITTER_EMAIL: 'test@example.com'
  })

  try {
    const outcome = await runCli(cwd, ['init', name, '--yes', '--starters', starterPack(), '--starter', 'acme-starter'])
    const manifest = JSON.parse(readFileSync(path.join(cwd, name, 'package.json'), 'utf-8'))
    return { output: outcome.output, manifest, code: outcome.code }
  } finally {
    process.env = saved
  }
}

afterEach(cleanup)

describe('stone init, the name of the project it creates', () => {
  it('writes the name that was asked for in package.json, not the name of the starter', async () => {
    const { manifest, output, code } = await init('my-shop')

    expect(code, output).toBe(0)
    expect(manifest.name).toBe('my-shop')
  })

  it('keeps a scoped name as it is', async () => {
    const { manifest } = await init('@acme/shop').catch(() => ({ manifest: { name: 'not scaffolded' } }))

    expect(manifest.name).toBe('@acme/shop')
  })

  it('leaves the rest of the starter manifest alone', async () => {
    const { manifest } = await init('my-shop')

    expect(manifest.version).toBe('1.0.0')
    expect(manifest.private).toBe(true)
    expect((manifest.scripts as Record<string, string>).dev).toBe('stone dev')
  })
})
