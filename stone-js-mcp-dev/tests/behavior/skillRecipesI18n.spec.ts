import { loadTranslations } from '@stone-js/i18n'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { CookieCollection, IncomingHttpEvent } from '@stone-js/http-core'
import { codeUnder, runSnippet, skillBlocks } from './skillSnippets'

/**
 * `stone-js-i18n`, on the server: the application, the handler and the test of the skill are run through a
 * real application and real HTTP events, and each rule and each pitfall it states is asserted on the answer.
 *
 * The browser half is in `skillRecipesI18nBrowser.spec.ts`, the zero-config build in
 * `skillRecipesI18nBuild.spec.ts`.
 */

const SKILL = 'stone-js-i18n/SKILL.md'

/** The catalogs the skill shows, read from its "Catalogs" block, in the shape the build hands the module. */
function catalogs (): Record<string, any> {
  const [block] = skillBlocks(SKILL).filter((candidate) => candidate.lang === '' && candidate.heading === 'Catalogs')
  const files: Record<string, unknown> = {}

  for (const line of block.code.split('\n')) {
    const file = /^app(\/i18n\/\S+)\s+(\{.*\})$/.exec(line)
    if (file !== null) { files[`/app${file[1]}`] = { default: JSON.parse(file[2]) } }
  }

  return loadTranslations(files as any)
}

const RESOURCES = catalogs()

const compile = async (heading: string, lang: 'ts' | 'js' = 'ts', index = 0, edit: (code: string) => string = (code) => code): Promise<Record<string, any>> =>
  await runSnippet(edit(codeUnder(SKILL, heading, lang)[index]))

/** Replaces text in a snippet and fails loudly when the text is not there, so an edit never goes unnoticed. */
const replacing = (from: string, to: string) => (code: string): string => {
  if (!code.includes(from)) { throw new Error(`The snippet does not contain: ${from}`) }
  return code.replace(from, to)
}

/** Handlers the skill does not have, for what a test needs around the skill's own code. */
const PROBES = `
import { EventHandler, Get } from '@stone-js/router'
import { t, translatorFor } from '@stone-js/i18n'

@EventHandler('/probe')
export class Probe {
  @Get('/')
  show (event: any) { return { eventLocale: event.locale, resolved: event.getMetadataValue('locale') } }
}

@EventHandler('/ns')
export class Namespaced {
  @Get('/')
  show (event: any) {
    const translator = translatorFor(event)
    return {
      plain: translator.t('hello', { name: 'Ada' }),
      prefixed: translator.t('common:hello', { name: 'Ada' }),
      option: translator.t('hello', { name: 'Ada', ns: 'common' })
    }
  }
}

@EventHandler('/taken')
export class Taken {
  constructor ({ i18n }: { i18n: any }) { this.i18n = i18n }

  private readonly i18n: any

  @Get('/')
  show () {
    const { t: taken } = this.i18n
    let message = 'did not throw'
    try { taken('hello', { name: 'Ada' }) } catch (error: any) { message = error.message }
    return { message, named: this.i18n.forLocale('fr').t('hello', { name: 'Ada' }) }
  }
}

@EventHandler('/slow')
export class Slow {
  constructor ({ i18n }: { i18n: any }) { this.i18n = i18n }

  private readonly i18n: any

  @Get('/')
  async show (event: any) {
    await new Promise((resolve) => setTimeout(resolve, event.getHeader('x-wait') === 'long' ? 60 : 5))
    return {
      standalone: t('hello', { name: 'Ada' }),
      bound: translatorFor(event).t('hello', { name: 'Ada' }),
      injected: this.i18n.t('hello', { name: 'Ada' })
    }
  }
}
`

interface Answer { status: number, body: any }

async function boot (modules: unknown[], resources: unknown = RESOURCES): Promise<any> {
  return await createTestApp({ modules, envFile: false, blueprint: { stone: { i18n: { resources } } } as any })
}

async function ask (app: any, url: string, headers: Record<string, string> = {}): Promise<Answer> {
  const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url, headers }))
  let body: unknown
  try { body = response.json() } catch { body = response.content }
  return { status: response.statusCode, body }
}

/** `makeIncomingHttpEvent` does not parse a `cookie` header, so the cookies are handed over as the adapters do. */
async function askWithCookie (app: any, url: string, cookie: string, headers: Record<string, string> = {}): Promise<Answer> {
  const event = IncomingHttpEvent.create({
    ip: '127.0.0.1',
    body: {},
    headers,
    url: new URL(url, 'http://localhost'),
    method: 'GET' as never,
    source: { rawEvent: {}, platform: 'test', rawContext: {} } as any,
    queryString: '',
    cookies: CookieCollection.create(cookie)
  })
  const response = await app.send(event)
  let body: unknown
  try { body = response.json() } catch { body = response.content }
  return { status: response.statusCode, body }
}

describe('stone-js-i18n: enable the module and translate', () => {
  it('reads the catalogs the skill shows', () => {
    expect(RESOURCES.fr.common.hello).toBe('Bonjour {{name}} !')
    expect(Object.keys(RESOURCES)).toEqual(['en', 'fr'])
  })

  it('translates in the language of the request, by decorator', async () => {
    const { Application } = await compile('Enable it')
    const { Greeter } = await compile('Translate')
    const app = await boot([Application, Greeter])

    expect((await ask(app, '/greet', { 'accept-language': 'fr' })).body).toEqual({
      bound: 'Bonjour Ada !',
      injected: 'Bonjour Ada !',
      plural: '3 articles',
      locale: 'fr'
    })
    expect((await ask(app, '/greet')).body).toEqual({
      bound: 'Hello Ada!',
      injected: 'Hello Ada!',
      plural: '3 items',
      locale: 'en'
    })
  })

  it('does the same by blueprint, with the options set one key at a time', async () => {
    const { Application, I18nConfig } = await compile('Enable it', 'js')
    const { Greeter } = await compile('Translate', 'js')
    const app = await boot([Application, I18nConfig, Greeter])

    const answer = await ask(app, '/greet', { 'accept-language': 'fr' })

    expect(answer.status).toBe(200)
    expect(answer.body).toEqual({ bound: 'Bonjour Ada !', injected: 'Bonjour Ada !', plural: '3 articles', locale: 'fr' })
  })

  it('runs the test the skill shows', async () => {
    const { Application } = await compile('Enable it')
    const { Greeter } = await compile('Translate')
    const pending: Array<Promise<void>> = []

    await runSnippet(codeUnder(SKILL, 'Test it', 'ts')[0], {
      '@stone-js/testing': () => ({
        createTestApp: async (options: any) => await createTestApp({ modules: [Application, Greeter], envFile: false, ...options })
      })
    }, { globals: { it: (_name: string, body: () => Promise<void>) => { pending.push(body()) } } })

    expect(pending).toHaveLength(1)
    await Promise.all(pending)
  })

  it('gives untranslated keys when a test supplies no resources', async () => {
    const { Application } = await compile('Enable it')
    const { Greeter } = await compile('Translate')
    const app = await createTestApp({ modules: [Application, Greeter], envFile: false })

    expect((await ask(app, '/greet', { 'accept-language': 'fr' })).body.injected).toBe('hello')
  })
})

describe('stone-js-i18n: which language a request gets', () => {
  let app: any

  beforeAll(async () => {
    const { Application } = await compile('Enable it')
    const { Probe } = await runSnippet(PROBES)
    app = await boot([Application, Probe])
  })

  const resolved = async (url: string, headers: Record<string, string> = {}): Promise<string> => (await ask(app, url, headers)).body.resolved

  it('puts a header over the query, and the query over Accept-Language', async () => {
    expect(await resolved('/probe', { 'accept-language': 'fr' })).toBe('fr')
    expect(await resolved('/probe?lang=fr', { 'accept-language': 'en' })).toBe('fr')
    expect(await resolved('/probe', { 'x-locale': 'fr', 'accept-language': 'en' })).toBe('fr')
    expect(await resolved('/probe?lang=fr', { 'x-locale': 'en' })).toBe('en')
  })

  it('matches a tag by its base and reads the weights of Accept-Language', async () => {
    expect(await resolved('/probe', { 'accept-language': 'fr-CA,fr;q=0.8' })).toBe('fr')
    expect(await resolved('/probe', { 'accept-language': 'fr;q=0.2, en;q=0.9' })).toBe('en')
  })

  it('skips a language it does not support and tries the next candidate', async () => {
    expect(await resolved('/probe', { 'x-locale': 'de' })).toBe('en')
    expect(await resolved('/probe?lang=de')).toBe('en')
    expect(await resolved('/probe', { 'x-locale': 'de', 'accept-language': 'fr' })).toBe('fr')
  })

  it('leaves event.locale at the event\'s own language', async () => {
    const { body } = await ask(app, '/probe', { 'accept-language': 'fr' })

    expect(body).toEqual({ eventLocale: 'en', resolved: 'fr' })
  })

  it('answers 500 to a locale cookie, and ignores the cookie once it is turned off', async () => {
    expect((await askWithCookie(app, '/probe', 'locale=fr')).status).toBe(500)

    const { Application } = await compile('Enable it', 'ts', 0, replacing("defaultNamespace: 'common' }", "defaultNamespace: 'common', cookie: false }"))
    const { Probe } = await runSnippet(PROBES)
    const safe = await boot([Application, Probe])

    expect((await askWithCookie(safe, '/probe', 'locale=fr')).body.resolved).toBe('en')
    expect((await askWithCookie(safe, '/probe', 'locale=fr', { 'accept-language': 'fr' })).body.resolved).toBe('fr')
  })
})

describe('stone-js-i18n: a language in the path', () => {
  it('reads the prefix, falls back on an unsupported one and needs the prefix on every route', async () => {
    const { Application } = await compile('A language in the path')
    const { Greeter } = await compile('Translate')
    const app = await boot([Application, Greeter])

    expect((await ask(app, '/fr/greet')).body.injected).toBe('Bonjour Ada !')
    expect((await ask(app, '/en/greet')).body.injected).toBe('Hello Ada!')
    expect((await ask(app, '/fr/greet', { 'x-locale': 'en' })).body.injected).toBe('Bonjour Ada !')

    const unsupported = await ask(app, '/de/greet')
    expect(unsupported.status).toBe(200)
    expect(unsupported.body.injected).toBe('Hello Ada!')

    expect((await ask(app, '/greet')).status).toBe(404)
  })

  it('renders a link to a localized route only when the parameter is handed over', async () => {
    const withReact = codeUnder(SKILL, 'A language in the path', 'ts')[0]
      .replace("import { NodeHttp } from '@stone-js/node-http-adapter'", "import { NodeHttp } from '@stone-js/node-http-adapter'\nimport { UseReact, Page, StoneLink, useService } from '@stone-js/use-react'")
      .replace('@NodeHttp()', '@UseReact()\n@NodeHttp()') + `
@Page('/about', { name: 'about' })
export class About {
  render () {
    const i18n = useService<any>('i18n')
    return (
      <div>
        <p>{i18n.t('hello', { name: 'Ada' })}</p>
        <StoneLink name='about' params={{ locale: 'fr' }}>with</StoneLink>
        <StoneLink name='about'>without</StoneLink>
      </div>
    )
  }
}
`
    const { Application, About } = await runSnippet(withReact, {}, { jsx: true })
    const shell = '<html><head><title>x</title><!--app-head--></head><body><div id="root"><!--app-html--></div></body></html>'
    const app = await createTestApp({
      modules: [Application, About],
      envFile: false,
      blueprint: { stone: { i18n: { resources: RESOURCES }, useReact: { htmlTemplateContent: shell } } } as any
    })

    const french = (await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/fr/about' }))).html()
    const english = (await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/en/about' }))).html()

    expect(french).toContain('Bonjour Ada !')
    expect(english).toContain('Hello Ada!')
    expect(french).toContain('href="/fr/about"')
    expect(french).toContain('href="#"')
  })
})

describe('stone-js-i18n: pitfalls', () => {
  const HEAD = `
import { StoneApp, Configuration, ConfigurationPriority } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { I18n, i18nBlueprint } from '@stone-js/i18n'

@Configuration({ priority: ConfigurationPriority.Sources })
export class Catalogs { configure (blueprint: any) { blueprint.set('stone.i18n.resources', ${JSON.stringify(RESOURCES)}) } }
`

  /** An application that gets its catalogs the way the build hands them over, then a configuration of the user. */
  async function configured (decorators: string, configure: string): Promise<Answer> {
    const source = `${HEAD}
@Routing()
${decorators}
@NodeHttp()
@StoneApp({ name: 'site' })
export class Application {}

@Configuration()
export class AppConfig { configure (blueprint: any) { ${configure} } }
`
    const { Application, Catalogs, AppConfig } = await runSnippet(source)
    const { Greeter } = await compile('Translate')
    const app = await createTestApp({ modules: [Application, Catalogs, AppConfig, Greeter], envFile: false })

    return await ask(app, '/greet', { 'accept-language': 'fr' })
  }

  it('loses every catalog to blueprint.set(i18nBlueprint)', async () => {
    const answer = await configured('', 'blueprint.set(i18nBlueprint)')

    expect(answer.status).toBe(200)
    expect(answer.body.injected).toBe('hello')
  })

  it('loses every catalog to blueprint.set(\'stone.i18n\', { ... })', async () => {
    const answer = await configured('@I18n()', "blueprint.set('stone.i18n', { locales: ['en', 'fr'], defaultNamespace: 'common' })")

    expect(answer.body.injected).toBe('hello')
  })

  it('keeps them when the keys are set one at a time', async () => {
    const answer = await configured('@I18n()', "blueprint.set('stone.i18n.locales', ['en', 'fr']); blueprint.set('stone.i18n.defaultNamespace', 'common')")

    expect(answer.body.injected).toBe('Bonjour Ada !')
  })

  it('does not find a key outside the default namespace unless it names it', async () => {
    const { Application } = await compile('Enable it', 'ts', 0, replacing(", defaultNamespace: 'common'", ''))
    const { Namespaced } = await runSnippet(PROBES)
    const app = await boot([Application, Namespaced])

    expect((await ask(app, '/ns', { 'accept-language': 'fr' })).body).toEqual({
      plain: 'hello',
      prefixed: 'Bonjour Ada !',
      option: 'Bonjour Ada !'
    })
  })

  it('breaks when the method is taken out of the translator, and translates for a named locale', async () => {
    const { Application } = await compile('Enable it')
    const { Taken } = await runSnippet(PROBES)
    const app = await boot([Application, Taken])

    const { body } = await ask(app, '/taken')

    expect(body.message).toContain("Cannot read properties of undefined (reading 'i18next')")
    expect(body.named).toBe('Bonjour Ada !')
  })

  it('gives the standalone t() the language of another request', async () => {
    const { Application } = await compile('Enable it')
    const { Slow } = await runSnippet(PROBES)
    const app = await boot([Application, Slow])

    const slowFrench = ask(app, '/slow', { 'accept-language': 'fr', 'x-wait': 'long' })
    await new Promise((resolve) => setTimeout(resolve, 10))
    const quickEnglish = ask(app, '/slow', { 'accept-language': 'en' })
    const [french, english] = await Promise.all([slowFrench, quickEnglish])

    expect(french.body.bound).toBe('Bonjour Ada !')
    expect(french.body.injected).toBe('Bonjour Ada !')
    expect(french.body.standalone).toBe('Hello Ada!')
    expect(english.body.standalone).toBe('Hello Ada!')
  })
})
