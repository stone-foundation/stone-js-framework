// @vitest-environment jsdom
import { createElement, type ReactNode } from 'react'
import { act, renderHook } from '@testing-library/react'
import { StoneContext } from '@stone-js/use-react-core'
import { I18nManager } from '../src/I18nManager'
import { useT } from '../src/react'

const resources = {
  en: {
    translation: { greeting: 'Hello' },
    landing: { hero: { title: 'Build once' }, shared: 'landing' },
    common: { shared: 'common', onlyCommon: 'only common' }
  },
  fr: {
    translation: { greeting: 'Bonjour' },
    landing: { hero: { title: 'Construisez une fois' }, shared: 'landing fr' },
    common: { shared: 'commun', onlyCommon: 'seulement commun' }
  }
}

const manager = (locale = 'en'): I18nManager => I18nManager.create({
  locale,
  fallbackLocale: 'en',
  locales: ['en', 'fr'],
  resources: structuredClone(resources)
})

/** A render of a Stone page: the container this render resolves its services from. */
const wrapperFor = (i18n: I18nManager) => {
  const context: any = { container: { make: (key: string) => key === 'i18n' ? i18n : undefined }, event: {}, data: {} }
  return ({ children }: { children: ReactNode }) => createElement(StoneContext.Provider, { value: context }, children)
}

describe('useT, the translator of the render in progress', () => {
  it('translates with the service of the container, nothing else to wire', () => {
    const { result } = renderHook(() => useT('landing'), { wrapper: wrapperFor(manager()) })

    expect(result.current('hero.title')).toBe('Build once')
    expect(result.current.t('hero.title')).toBe('Build once')
  })

  it('takes the service of its own render: two requests, two containers, two locales', () => {
    const english = renderHook(() => useT('landing'), { wrapper: wrapperFor(manager('en')) })
    const french = renderHook(() => useT('landing'), { wrapper: wrapperFor(manager('fr')) })

    expect(english.result.current('hero.title')).toBe('Build once')
    expect(french.result.current('hero.title')).toBe('Construisez une fois')
  })

  it('works with one namespace, a list of them tried in order, or none at all', () => {
    const wrapper = wrapperFor(manager())
    const list = renderHook(() => useT(['landing', 'common']), { wrapper }).result.current
    const none = renderHook(() => useT(), { wrapper }).result.current

    expect(list('shared')).toBe('landing')
    expect(list('onlyCommon')).toBe('only common')
    expect(none('greeting')).toBe('Hello')
    expect(none('hero.title')).toBe('hero.title')
  })

  it('keeps the same translator while a view re-renders with the same namespaces', () => {
    const { result, rerender } = renderHook(({ ns }: { ns: string[] }) => useT(ns), {
      wrapper: wrapperFor(manager()),
      initialProps: { ns: ['landing', 'common'] }
    })
    const first = result.current

    // A new array with the same content is the same binding.
    rerender({ ns: ['landing', 'common'] })
    expect(result.current).toBe(first)

    // Other content, other binding.
    rerender({ ns: ['common'] })
    expect(result.current).not.toBe(first)
    expect(result.current('shared')).toBe('common')
  })

  it('gives a view the translator of the new locale when the service changes locale', async () => {
    const i18n = manager('en')
    const { result, rerender } = renderHook(() => useT('landing'), { wrapper: wrapperFor(i18n) })
    const before = result.current

    expect(before('hero.title')).toBe('Build once')

    await act(async () => { await i18n.setLocale('fr') })
    rerender()

    expect(result.current).not.toBe(before)
    expect(result.current('hero.title')).toBe('Construisez une fois')
    expect(result.current.locale).toBe('fr')
  })

  it('says so when it is not rendered by Stone, instead of translating nothing', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(() => renderHook(() => useT('landing'))).toThrow(/no Stone context/)

    quiet.mockRestore()
  })
})
