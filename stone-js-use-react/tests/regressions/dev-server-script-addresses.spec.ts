// @vitest-environment node
import { runInNewContext } from 'node:vm'
import { startDevProject, type DevProject } from './dev-project'

/**
 * Every address the development server of a React application is asked for, answered by the real
 * `runDevServer` over a real project. Nothing is mocked: see `dev-project.ts`.
 */
describe('stone dev, asked for a script', () => {
  let dev: DevProject

  beforeAll(async () => {
    dev = await startDevProject({
      'app/Application.ts': `import { Excluded } from '@stone-js/http-core'
export const application = Excluded.create()
`
    })
  }, 60_000)

  afterAll(async () => {
    await dev?.stop()
  })

  it('serves the environment script at the address the built application asks for it, and names that address in the page', async () => {
    // The build writes `dist/env/environments.js` and puts `<script src="/env/environments.js">` in the
    // page, and a page that names the script itself (a `head()` that adds it, a hand-written template)
    // names that address. The development server kept its copy at `/environments.js` only, so the
    // same page that works built was a 500 (`ENOENT`) in `stone dev`.
    const page = await (await fetch(dev.origin + '/')).text()
    const response = await fetch(dev.origin + '/env/environments.js')
    const body = await response.text()

    expect(/<script src="([^"]*environments\.js)"><\/script>/.exec(page)?.[1]).toBe('/env/environments.js')
    expect({ status: response.status, type: response.headers.get('content-type') ?? '', defines: body.includes('window.process.env') })
      .toEqual({ status: 200, type: expect.stringContaining('javascript'), defines: true })
    // Run the script the way a browser does and read what it defines, whatever way it quotes the values.
    const browser: { process?: { env?: Record<string, string> } } = {}
    runInNewContext(body, { window: browser })
    expect(browser.process?.env).toEqual({ APP_NAME: 'probe' })
  })

  it('answers 404, not a server error, to the address of a script that is not a file of the application', async () => {
    const answers: Record<string, number> = {}

    for (const path of ['/nonexistent.js', '/fr/nope.tsx', '/x/y.mjs', '/missing.ts', '/fr/environments.js', '/missing.js?v=1']) {
      answers[path] = (await fetch(dev.origin + path)).status
    }

    // It was a 500 for every one of them (`ENOENT: no such file or directory, open '/nonexistent.js'`,
    // thrown by the `load` hook of the plugin that strips excluded modules) and Vite covered the page
    // with its error overlay. The minimal fix hands them back to Vite, which answers any address it
    // cannot serve with the application shell and a 200: a script that does not exist, told as found.
    // The script is not there, and what is answered is 404.
    expect(answers).toEqual({
      '/nonexistent.js': 404,
      '/fr/nope.tsx': 404,
      '/x/y.mjs': 404,
      '/missing.ts': 404,
      '/fr/environments.js': 404,
      '/missing.js?v=1': 404
    })
  })

  it('still answers the application shell to an address that is not a script, so a deep link of the application works', async () => {
    for (const path of ['/fr/about', '/missing.css']) {
      const response = await fetch(dev.origin + path)

      expect({ path, status: response.status, type: response.headers.get('content-type') })
        .toEqual({ path, status: 200, type: expect.stringContaining('text/html') })
    }
  })

  it('still serves, and still strips the excluded imports from, a script that is a file of the application', async () => {
    // The neighbour of the fix above: a script that exists must keep going through the same hook.
    const response = await fetch(`${dev.origin}/@fs${dev.project}/app/Application.ts`)
    const body = await response.text()

    expect(response.status).toBe(200)
    expect(body).toContain('application')
    expect(body).not.toContain('@stone-js/http-core')
  })
})
