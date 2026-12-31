import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'create-stone.mjs')

describe('create-stone (real process)', () => {
  let cwd

  beforeEach(() => { cwd = mkdtempSync(join(tmpdir(), 'create-stone-')) })
  afterEach(() => { rmSync(cwd, { recursive: true, force: true }) })

  // `pnpm dlx @stone-js/create` runs the script with `@stone-js/cli` installed beside it but no `stone`
  // binary on the PATH. An empty PATH is that situation without depending on the machine.
  it('reaches `stone init` without a `stone` binary on the PATH', () => {
    const result = spawnSync(process.execPath, [script, '--help'], {
      cwd,
      env: { PATH: '' },
      encoding: 'utf-8'
    })

    expect(result.stderr).not.toContain('ENOENT')
    expect(result.stdout).toContain('stone init')
    expect(result.status).toBe(0)
  })

  it('forwards the exit code of `stone init`', () => {
    const result = spawnSync(process.execPath, [script, '--no-such-flag'], {
      cwd,
      env: { PATH: '' },
      encoding: 'utf-8'
    })

    expect(result.stderr).not.toContain('ENOENT')
    expect(result.status).not.toBe(0)
  })
})
