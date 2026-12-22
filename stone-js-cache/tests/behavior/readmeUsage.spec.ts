import { Config } from '@stone-js/config'
import { Container } from '@stone-js/service-container'
import { CacheServiceProvider } from '../../src/CacheServiceProvider'
import { codeBlocks, runSnippet, type SnippetModules } from './readmeSnippets'

/** What the snippets import: this package is read from its sources, the others from their builds. */
const modules: SnippetModules = {
  '@stone-js/core': async () => await import('@stone-js/core'),
  '@stone-js/cache': async () => ({
    ...await import('../../src/decorators/Cache'),
    ...await import('../../src/decorators/Cacheable')
  })
}

/** A real container with the real cache provider, as the kernel builds it for an event. */
function boot (): Container {
  const container = Container.create()
  container.instance('blueprint', Config.create({ stone: { cache: {} } }))
  new CacheServiceProvider(container as any).register()

  return container
}

/**
 * The "Use the cache" snippet, run as written: it is read from the README itself, compiled the way the
 * build compiles it, and resolved by the real container, which hands a class that asks for `cache` the
 * store the real provider bound. The README and the test cannot drift apart, because the test has no copy
 * of the snippet.
 */
describe('README: Use the cache', () => {
  it('a service that asks for `cache` computes a report once and serves it from the cache after', async () => {
    const [snippet] = codeBlocks('Use the cache')
    const { ReportService } = await runSnippet(snippet, modules)
    const container = boot()
    const cache = container.make<any>('cache')
    await cache.clear()

    const first = await container.resolve<any>(ReportService).monthly(2026)

    expect(await cache.get('report:2026')).toEqual(first)
    expect(await container.resolve<any>(ReportService).monthly(2026)).toEqual(first)
  })
})
