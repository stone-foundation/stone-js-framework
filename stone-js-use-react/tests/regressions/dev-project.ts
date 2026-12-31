import { tmpdir } from 'node:os'
import { createServer } from 'node:net'
import { Config } from '@stone-js/config'
import { IncomingEvent } from '@stone-js/core'
import type { ConsoleContext } from '@stone-js/cli'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ViteDevServer } from 'vite'
import { runDevServer } from '../../src/cli/react-utils'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import {
  GenerateEntryPointFileMiddleware,
  GenerateDevHtmlTemplateFileMiddleware,
  GeneratePublicEnvFileDevMiddleware
} from '../../src/cli/ReactDevMiddleware'

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

/**
 * A `stone dev` that is running over a throw-away project.
 */
export interface DevProject {
  /** The real path of the project folder. */
  project: string
  /** The address the development server answers on. */
  origin: string
  /** Stops the server and removes the project. */
  stop: () => Promise<void>
}

/**
 * Ask the operating system for a port nobody is using.
 *
 * @returns A free TCP port.
 */
const freePort = async (): Promise<number> => await new Promise((resolve) => {
  const probe = createServer()
  probe.listen(0, '127.0.0.1', () => {
    const { port } = probe.address() as { port: number }
    probe.close(() => resolve(port))
  })
})

/**
 * `stone dev` of a React application, the way the command starts it: the real dev files are
 * generated into `.stone/`, then the real `runDevServer` serves them with Vite. Nothing is mocked
 * but the working directory, which is what points every Stone path helper at the project.
 *
 * The project lives in a throw-away folder whose `node_modules` is this package's own, so Babel and
 * the Stone packages resolve exactly as they do for an installed application. Its `app/` holds one
 * module and its `.env.public` one variable; `files` adds to them, relative to the project.
 *
 * @param files - More files for the project, by path.
 * @param input - The glob of the application's modules (`stone.builder.input.all`), when it is not the default.
 * @returns The running project.
 */
export const startDevProject = async (
  files: Record<string, string> = {},
  input?: string
): Promise<DevProject> => {
  // `process.cwd()` is always the real path of the folder, so the project is too.
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'stone-dev-')))
  symlinkSync(join(packageRoot, 'node_modules'), join(project, 'node_modules'), 'dir')

  const port = await freePort()
  const all: Record<string, string> = {
    'package.json': '{ "name": "probe", "type": "module" }\n',
    'app/Application.ts': 'export const application = 1\n',
    '.env.public': 'APP_NAME=probe\n',
    'stone.config.mjs': `export default {
      ${input === undefined ? '' : `input: { all: ${JSON.stringify(input)} },`}
      server: { printUrls: false },
      vite: {
        server: { host: '127.0.0.1', port: ${port}, strictPort: true },
        // The project's \`node_modules\` is this package's own, so Vite's default cache folder is shared by
        // every project that runs at once (two test files, two processes): their dependency bundling
        // renames the same folders and rejects after a project is removed. Each project keeps its own.
        cacheDir: '.vite-cache',
        // The dependency optimizer would bundle \`react\` in the background, and a test that stops the project
        // before it is done makes the optimizer reject after the test is over (\`Cannot read properties of
        // undefined (reading 'imports')\`). Nothing here needs bundled dependencies: the tests read what
        // the server answers, they do not run it in a browser.
        optimizeDeps: { noDiscovery: true, include: [] },
        logLevel: 'silent'
      }
    }\n`,
    ...files
  }

  for (const [path, content] of Object.entries(all)) {
    mkdirSync(dirname(join(project, path)), { recursive: true })
    writeFileSync(join(project, path), content, 'utf-8')
  }

  vi.spyOn(process, 'cwd').mockReturnValue(project)

  const context = {
    event: IncomingEvent.create({ source: { rawEvent: {}, rawContext: {}, platform: 'test' } }),
    blueprint: Config.create({ stone: { builder: { language: 'typescript', ...(input === undefined ? {} : { input: { all: input } }) } } }),
    commandOutput: { info: () => undefined }
  } as unknown as ConsoleContext
  const next = async (passed: ConsoleContext): Promise<any> => passed.blueprint

  await GenerateEntryPointFileMiddleware(context, next)
  await GenerateDevHtmlTemplateFileMiddleware(context, next)
  await GeneratePublicEnvFileDevMiddleware(context, next)

  const server: ViteDevServer = await runDevServer()

  return {
    project,
    origin: `http://127.0.0.1:${port}`,
    stop: async () => {
      // A module still being transformed when the server closes rejects after the test is over.
      await server.waitForRequestsIdle().catch(() => undefined)
      await server.close()
      vi.restoreAllMocks()
      rmSync(project, { recursive: true, force: true })
    }
  }
}
