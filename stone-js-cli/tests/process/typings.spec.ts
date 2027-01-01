// @vitest-environment node
import path from 'node:path'
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { DEADLINE_MS, cleanup, createCliProject, runCli } from './cliProject'

/**
 * `stone typings` runs the TypeScript checker of the project and ends with its status.
 *
 * It used to run `node node_modules/.bin/tsc`. That file is the checker's own script only when the
 * package manager links the package (npm). pnpm writes a `sh` shim there, and Node cannot run it:
 * the command died with a `SyntaxError` on the first line of the shim. A project that does not
 * list `typescript` itself (the starters do not) had no such file at all.
 *
 * These run the real CLI on a real project, with a real checker: only the layout of `node_modules`
 * decides whether the command works, and a test double would hide exactly that.
 */

afterEach(cleanup)

/** A TypeScript project in the layout pnpm leaves: `node_modules/.bin/tsc` is a `sh` shim. */
function typescriptProject (source: string, shim: boolean): string {
  const project = createCliProject()

  mkdirSync(path.join(project, 'app'), { recursive: true })
  writeFileSync(path.join(project, 'app', 'main.ts'), source, 'utf-8')
  writeFileSync(path.join(project, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { target: 'es2022', module: 'esnext', moduleResolution: 'bundler', strict: true, noEmit: true },
    include: ['app']
  }), 'utf-8')

  if (shim) {
    mkdirSync(path.join(project, 'node_modules', '.bin'), { recursive: true })
    const tsc = path.join(project, 'node_modules', '.bin', 'tsc')
    writeFileSync(tsc, '#!/bin/sh\n# Resolve $0 through symlinks so basedir is the shim\'s real directory.\nexit 1\n', 'utf-8')
    chmodSync(tsc, 0o755)
  }

  return project
}

describe('stone typings', () => {
  it('checks the project and ends with 0 when it is well typed, whatever node_modules/.bin/tsc is', async () => {
    const project = typescriptProject('export const answer: number = 42\n', true)

    const outcome = await runCli(project, ['typings'])

    expect(outcome.output).not.toContain('SyntaxError')
    expect(outcome.code).toBe(0)
  }, DEADLINE_MS + 10_000)

  it('reports a type error and ends with a status that is not 0', async () => {
    const project = typescriptProject("export const answer: number = 'forty-two'\n", true)

    const outcome = await runCli(project, ['typings'])

    expect(outcome.output).not.toContain('SyntaxError')
    expect(outcome.output).toContain('TS2322')
    expect(outcome.code).not.toBe(0)
  }, DEADLINE_MS + 10_000)

  it('works in a project that has no node_modules/.bin/tsc at all', async () => {
    const project = typescriptProject("export const answer: number = 'forty-two'\n", false)

    const outcome = await runCli(project, ['typings'])

    expect(outcome.output).not.toContain('MODULE_NOT_FOUND')
    expect(outcome.output).toContain('TS2322')
    expect(outcome.code).not.toBe(0)
  }, DEADLINE_MS + 10_000)
})
