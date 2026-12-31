import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const packageRoot = resolve(__dirname, '../..')
const builtEntry = resolve(packageRoot, 'dist/index.js')

describe('discoverAppModules, when the runner does not transform the import', () => {
  it('names the file it could not load and the way out', () => {
    // `discoverAppModules` imports each application file with a native `import()`. When this package
    // sits in `node_modules`, Vitest externalises it, the import is Node's own, and Node cannot read
    // an application's TypeScript: the project sees `SyntaxError: Invalid or unexpected token`, with
    // no stack, no file and no hint that `server.deps.inline` is the fix. Reproduced here the way it
    // happens, by running the built package in a plain Node process with no transform at all.
    expect(existsSync(builtEntry), 'build the package first: this test runs dist/index.js').toBe(true)

    const script = `
      import { discoverAppModules } from ${JSON.stringify(pathToFileURL(builtEntry).href)}
      try {
        await discoverAppModules({ pattern: 'tests/fixtures/untransformed/**/*.js' })
        console.log('LOADED')
      } catch (error) {
        console.log(String(error?.message ?? error))
      }
    `
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: packageRoot, encoding: 'utf8' })
    const message = run.stdout

    expect(message).toContain('Widget.js')
    expect(message).toContain('server.deps.inline')
  })
})
