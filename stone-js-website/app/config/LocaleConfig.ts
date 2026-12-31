import { Configuration, IBlueprint } from '@stone-js/core'

/**
 * The languages of the site, in one place.
 *
 * `stone.i18n.*` is the `@stone-js/i18n` module's own configuration. `app.locales` is what the site adds
 * to it: how each language is named in the language switcher, and whether its content is complete enough to
 * be offered. Add a language by adding its catalogs (`app/**\/i18n/<locale>/` and `content/**\/<locale>/`),
 * one line here, and flipping `ready` when it is complete.
 */
@Configuration()
export class LocaleConfig {
  configure (blueprint: IBlueprint): void {
    // One key at a time: `blueprint.set('stone.i18n', { ... })` would replace the whole bucket and drop the
    // catalogs the build injected into it.
    blueprint.set('stone.i18n.locale', 'en')
    blueprint.set('stone.i18n.locales', ['en'])
    blueprint.set('stone.i18n.fallbackLocale', 'en')
    blueprint.set('stone.i18n.defaultNamespace', 'common')
    blueprint.set('app.locales', [
      { code: 'en', label: 'English', ready: true }
    ])
  }
}

