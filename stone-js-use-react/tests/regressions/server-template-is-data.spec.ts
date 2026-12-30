// @vitest-environment node
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Config } from '@stone-js/config'
import { execFileSync } from 'node:child_process'
import { IncomingEvent } from '@stone-js/core'
import type { ConsoleContext } from '@stone-js/cli'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { GenerateReactServerFileMiddleware } from '../../src/cli/ReactBuildMiddleware'

/**
 * `index.html` is DATA that the built SSR server hands to every visitor. The build freezes it into
 * `.stone/tmp/template.mjs`, and the server imports that file at start. The file is generated, and
 * whatever the document contains must come out of the import byte for byte: a backtick, a `${...}`
 * and a backslash are all ordinary characters in an HTML page (a code sample, a price, a Windows
 * path in a help text).
 *
 * Nothing here is mocked: the real middleware writes the real file into a real project folder, and
 * a real Node process imports it, the way the built server does.
 */
describe('the HTML template frozen into the SSR server', () => {
  let project: string

  beforeEach(() => {
    project = mkdtempSync(join(tmpdir(), 'stone-template-'))
    mkdirSync(join(project, 'dist', '.stone', 'tmp'), { recursive: true })
    mkdirSync(join(project, '.stone', 'tmp'), { recursive: true })
    vi.spyOn(process, 'cwd').mockReturnValue(project)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    rmSync(project, { recursive: true, force: true })
  })

  /**
   * Run the real generator over a document and read back what the built server would import.
   *
   * @param html - The document the application ships as `index.html`.
   * @returns What `indexHtmlTemplate` is once the generated module is imported, or the error Node threw.
   */
  const importedTemplate = async (html: string): Promise<{ template?: string, error?: string }> => {
    writeFileSync(join(project, 'dist', '.stone', 'tmp', 'index.html'), html, 'utf-8')

    const context = {
      event: IncomingEvent.create({ source: { rawEvent: {}, rawContext: {}, platform: 'test' } }),
      blueprint: Config.create({ stone: { builder: { language: 'typescript' } } }),
      commandOutput: { info: () => undefined }
    } as unknown as ConsoleContext

    await GenerateReactServerFileMiddleware(context, async (passed) => passed.blueprint)

    const file = join(project, '.stone', 'tmp', 'template.mjs')
    const script = `import(${JSON.stringify('file://' + file)}).then(
      (m) => console.log(JSON.stringify({ template: m.indexHtmlTemplate })),
      (e) => console.log(JSON.stringify({ error: e.name + ': ' + e.message }))
    )`

    return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf-8' }))
  }

  it('serves a document that contains a backtick, a template placeholder and a backslash exactly as written', async () => {
    const documents: Record<string, string> = {
      backtick: '<body>run `npm run dev` to start</body>',
      placeholder: '<body>total: ${1 + 1}</body>',
      backslash: '<body>C:\\users\\x</body>'
    }

    const served: Record<string, string> = {}

    for (const [name, html] of Object.entries(documents)) {
      const result = await importedTemplate(html)
      served[name] = result.error ?? result.template ?? ''
    }

    // Today: `backtick` and `backslash` fail to import (`SyntaxError: Unexpected identifier 'npm'`,
    // `Invalid Unicode escape sequence`), and `placeholder` is silently EVALUATED (`total: 2`).
    expect(served).toEqual(documents)
  })

  it('serves an ordinary document byte for byte: quotes, new lines, accents and the line separators', async () => {
    const html = '<!doctype html>\n<html lang="fr">\n<body title=\'x\'>é "double" \'single\' \u2028 \u2029 \u00e9 $ {not a placeholder}</body>\n</html>\n'

    expect(await importedTemplate(html)).toEqual({ template: html })
  })

  it('still puts the public environment script where the marker is, in a document that holds a backtick', async () => {
    writeFileSync(join(project, '.env.public'), 'APP_NAME=probe\n', 'utf-8')

    const { template } = await importedTemplate('<head><!--env-js--></head><body>run `npm run dev`</body>')

    expect(template).toBe('<head><script src="/env/environments.js"></script></head><body>run `npm run dev`</body>')
  })
})
