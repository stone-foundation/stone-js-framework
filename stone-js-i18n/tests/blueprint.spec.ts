import { I18n } from '../src/decorators/I18n'
import { I18nManager } from '../src/I18nManager'
import { i18nBlueprint } from '../src/options/I18nBlueprint'
import { loadTranslations } from '../src/loadTranslations'
import { defineConfig, defineStoneApp, stoneApp, StoneApp, type IBlueprint } from '@stone-js/core'

/**
 * What the build injects: the plain `stone` blueprint `generateI18nModule` emits, carrying the locales
 * the scan found and the catalogs, eager (`resources`) or lazy (`loaders`).
 */
function injected (lazy: boolean): Record<string, unknown> {
  const i18n = lazy
    ? {
        locales: ['en', 'fr'],
        loaders: {
          '../../app/i18n/en/landing.json': async () => ({ default: { title: 'Hello' } }),
          '../../app/i18n/fr/landing.json': async () => ({ default: { title: 'Bonjour' } })
        }
      }
    : {
        locales: ['en', 'fr'],
        resources: loadTranslations({
          '../../app/i18n/en/landing.json': { default: { title: 'Hello' } },
          '../../app/i18n/fr/landing.json': { default: { title: 'Bonjour' } }
        })
      }

  return { stone: { i18n } }
}

/**
 * Run the real boot sequence (`stoneApp().run()`: modules applied in order, then every
 * `@Configuration` after them) with an adapter that hands the finished blueprint back.
 */
async function boot (modules: unknown[]): Promise<IBlueprint> {
  const capture = {
    stone: {
      adapters: [{ alias: 'capture', default: true, resolver: (blueprint: IBlueprint) => ({ run: async () => blueprint }) }]
    }
  }
  return await stoneApp({ modules: [defineStoneApp(() => 'ok', { name: 'test' }, [i18nBlueprint]), capture, ...modules] }).run()
}

describe.each([
  ['eager catalogs (`resources`)', false],
  ['lazy catalogs (`loaders`)', true]
])('configuring i18n after the build injected %s', (_label, lazy) => {
  /** Lazy catalogs are fetched by the middleware before a render; do the same here. */
  const translate = async (blueprint: IBlueprint, locale: string): Promise<string> => {
    const i18n = I18nManager.create(blueprint.get('stone.i18n', {}))
    await i18n.loadLocale(locale)
    return i18n.forLocale(locale).t('title', { ns: 'landing' })
  }

  const catalogsOf = (blueprint: IBlueprint): unknown =>
    blueprint.get(lazy ? 'stone.i18n.loaders' : 'stone.i18n.resources')

  it('keeps the catalogs the build injected when nothing else is configured', async () => {
    const blueprint = await boot([injected(lazy)])

    expect(await translate(blueprint, 'fr')).toBe('Bonjour')
  })

  it('LOSES them when a configuration sets the whole `stone.i18n` bucket (the README used to show this)', async () => {
    // A `@Configuration` runs after every module has been applied, so the injected catalogs are already
    // in the bucket when it replaces it. Nothing fails: every key then comes back as itself.
    const configuration = defineConfig((blueprint) => {
      blueprint.set('stone.i18n', { locale: 'fr', locales: ['en', 'fr'], fallbackLocale: 'en' })
    })

    const blueprint = await boot([injected(lazy), configuration])

    expect(catalogsOf(blueprint)).toBeUndefined()
    expect(await translate(blueprint, 'fr')).toBe('title')
  })

  it('keeps them when each option is set on its own key (the documented way)', async () => {
    const configuration = defineConfig((blueprint) => {
      blueprint.set('stone.i18n.locale', 'fr')
      blueprint.set('stone.i18n.fallbackLocale', 'en')
      blueprint.set('stone.i18n.timeZone', 'America/Port-au-Prince')
    })

    const blueprint = await boot([injected(lazy), configuration])

    expect(blueprint.get('stone.i18n.locale')).toBe('fr')
    expect(blueprint.get('stone.i18n.timeZone')).toBe('America/Port-au-Prince')
    expect(catalogsOf(blueprint)).toBeDefined()
    expect(await translate(blueprint, 'fr')).toBe('Bonjour')
    expect(await translate(blueprint, 'en')).toBe('Hello')
  })

  it('keeps them when a configuration adds a fragment with `blueprint.add`, which merges deeply', async () => {
    const configuration = defineConfig((blueprint) => {
      blueprint.add('stone.i18n', { locale: 'fr', fallbackLocale: 'en' })
    })

    const blueprint = await boot([injected(lazy), configuration])

    expect(blueprint.get('stone.i18n.locale')).toBe('fr')
    expect(await translate(blueprint, 'fr')).toBe('Bonjour')
  })

  it('keeps them when the options are declared with `@I18n({...})`', async () => {
    @I18n({ locale: 'fr', fallbackLocale: 'en' })
    @StoneApp({ name: 'decorated' })
    class Application { handle (): string { return 'ok' } }

    const blueprint = await boot([injected(lazy), Application])

    expect(blueprint.get('stone.i18n.locale')).toBe('fr')
    expect(await translate(blueprint, 'fr')).toBe('Bonjour')
  })
})
