import { logger } from '../../src/options/LoggerConfig'
import { stoneBlueprint } from '../../src/options/StoneBlueprint'

/**
 * Keys the blueprint used to declare and that nothing ever read.
 *
 * `stone.timezone`, `stone.locale` and `stone.fallback_locale` promised a behavior no package kept (the
 * locale and the time zone belong to `@stone-js/i18n`, under `stone.i18n`), and `stone.logger.useColors`
 * promised colored logs the logger never produced. A key a blueprint declares is a promise, so what
 * cannot be kept is not declared: an application that still sets one of them is not broken (an unknown key
 * is ignored), and it is not told something false either.
 */
describe('the keys the blueprint of the core does not declare', () => {
  it.each(['timezone', 'locale', 'fallback_locale', 'fallbackLocale'])('declares no `stone.%s`', (key) => {
    expect(stoneBlueprint.stone).not.toHaveProperty(key)
  })

  it('declares no `stone.logger.useColors`, and keeps the options of the logger that something reads', () => {
    expect(stoneBlueprint.stone.logger).not.toHaveProperty('useColors')
    expect(logger).toEqual({ useTimestamp: false, level: 'error', resolver: expect.any(Function) })
  })
})
