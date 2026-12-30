import { codeUnder, skillBlocks } from './skillSnippets'
import { build, cleanup, serve, writeProject, type Files } from './skillBuilds'

/**
 * `stone-js-i18n`, build half: a backend project is written from the skill's own files (the application, the
 * handler and the catalogs), built with the CLI and started. What the skill says of the zero-config catalogs and
 * of the log level is read from the build's output and from the running server, nothing is registered by hand.
 *
 * It is slow (a build is several seconds) and it writes under the system temporary directory, outside the
 * repository.
 */

const SKILL = 'stone-js-i18n/SKILL.md'

afterAll(cleanup)

/** The catalog files the skill shows, as the project's files: `app/i18n/<locale>/<namespace>.json`. */
function catalogFiles (): Files {
  const [block] = skillBlocks(SKILL).filter((candidate) => candidate.lang === '' && candidate.heading === 'Catalogs')
  const files: Files = {}

  for (const line of block.code.split('\n')) {
    const file = /^(app\/i18n\/\S+)\s+(\{.*\})$/.exec(line)
    if (file !== null) { files[file[1]] = file[2] }
  }

  return files
}

/** A backend project: the Rollup build resolves its Babel presets from the project, hence `babel: true`. */
const project = (files: Files): string => writeProject({
  'package.json': JSON.stringify({
    name: 'recipe',
    private: true,
    type: 'module',
    version: '0.0.0',
    dependencies: { '@stone-js/core': '*', '@stone-js/router': '*', '@stone-js/i18n': '*', '@stone-js/node-http-adapter': '*' },
    devDependencies: { '@stone-js/cli': '*' }
  }),
  'tsconfig.json': JSON.stringify({
    compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler', strict: true, skipLibCheck: true, noEmit: true },
    include: ['app']
  }),
  'stone.config.mjs': "import { defineBuilderConfig } from '@stone-js/cli'\nexport default defineBuilderConfig({})\n",
  ...files
}, { babel: true })

const get = async (origin: string, path: string, headers: Record<string, string> = {}): Promise<{ status: number, body: any }> => {
  const response = await fetch(`${origin}${path}`, { headers })
  const text = await response.text()
  let body: unknown = text
  try { body = JSON.parse(text) } catch {}
  return { status: response.status, body }
}

describe('stone-js-i18n: the build finds the catalogs', () => {
  it('translates from app/i18n with nothing registered, and answers 500 to a locale cookie', async () => {
    const root = project({
      ...catalogFiles(),
      'app/Application.ts': codeUnder(SKILL, 'Enable it', 'ts')[0],
      'app/Greeter.ts': codeUnder(SKILL, 'Translate', 'ts')[0]
    })

    const built = await build(root)
    expect(built.ok).toBe(true)
    expect(built.output).toContain('i18n: 2 catalog(s), 2 locale(s) (en, fr)')

    const { origin } = await serve(root, 'dist/server.mjs')

    expect((await get(origin, '/greet?lang=fr')).body.injected).toBe('Bonjour Ada !')
    expect((await get(origin, '/greet', { 'accept-language': 'fr-CA,fr;q=0.8' })).body.bound).toBe('Bonjour Ada !')
    expect((await get(origin, '/greet', { 'x-locale': 'de' })).body.injected).toBe('Hello Ada!')
    expect((await get(origin, '/greet')).body.plural).toBe('3 items')
    expect((await get(origin, '/greet', { cookie: 'locale=fr' })).status).toBe(500)
  }, 240_000)

  it('warns that there is nothing to translate with, at the warn level only', async () => {
    const application = (logger: string): Files => ({
      'app/Application.ts': `
import { StoneApp } from '@stone-js/core'
import { Routing, EventHandler, Get } from '@stone-js/router'
import { I18n } from '@stone-js/i18n'
import { NodeHttp } from '@stone-js/node-http-adapter'

@Routing()
@I18n({ locales: ['en', 'fr'] })
@NodeHttp()
@StoneApp({ name: 'site'${logger} })
export class Application {}

@EventHandler('/ping')
export class Ping {
  @Get('/')
  ping (): string { return 'pong' }
}
`
    })

    const quiet = project(application(''))
    const loud = project(application(", logger: { level: 'warn' }"))
    expect((await build(quiet)).ok).toBe(true)
    expect((await build(loud)).ok).toBe(true)

    const silent = await serve(quiet, 'dist/server.mjs')
    await get(silent.origin, '/ping')
    const warned = await serve(loud, 'dist/server.mjs')
    await get(warned.origin, '/ping')

    expect(silent.printed()).not.toContain('No catalogs registered')
    expect(warned.printed()).toContain('[@stone-js/i18n] No catalogs registered')
  }, 360_000)
})
