import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/extending/package'

const BLUEPRINT = `import { StoneBlueprint } from '@stone-js/core'
import { CacheServiceProvider } from './CacheServiceProvider'

export const cacheBlueprint = {
  stone: {
    providers: [CacheServiceProvider],
    cache: { driver: 'memory' } // config defaults consumers can override
  }
} satisfies Partial<StoneBlueprint>`

const PROVIDER = `import { IBlueprint, IContainer, Provider } from '@stone-js/core'
import { createCache } from './createCache' // your own code: any store with get and set

@Provider()
export class CacheServiceProvider {
  private readonly container: IContainer
  private readonly blueprint: IBlueprint

  constructor ({ container, blueprint }: { container: IContainer, blueprint: IBlueprint }) {
    this.container = container
    this.blueprint = blueprint
  }

  register (): void {
    const driver = this.blueprint.get<string>('stone.cache.driver', 'memory')
    this.container.singleton('cache', () => createCache(driver))
  }
}`

const DECORATOR = `import { addBlueprint, classDecoratorLegacyWrapper, ClassType } from '@stone-js/core'
import { cacheBlueprint } from './blueprint'

export const Cache = (options: { driver?: string } = {}): ClassDecorator =>
  classDecoratorLegacyWrapper((target: ClassType, context: ClassDecoratorContext): undefined => {
    addBlueprint(target, context, cacheBlueprint, { stone: { cache: options } })
  })`

const USE_DECL = `import { StoneApp } from '@stone-js/core'
import { Cache } from '@acme/stone-cache'

@Cache({ driver: 'redis' })
@StoneApp({ name: 'app' })
export class Application {}`

const USE_IMP = `import { defineStoneApp } from '@stone-js/core'
import { cacheBlueprint } from '@acme/stone-cache'

export const App = defineStoneApp({ name: 'app' }, [
  cacheBlueprint,
  { stone: { cache: { driver: 'redis' } } } // the same override, as a fragment
])`

const TEST = `import { defineStoneApp } from '@stone-js/core'
import { defineRoute, routerBlueprint } from '@stone-js/router'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { expect, it } from 'vitest'
import { cacheBlueprint } from '../src/blueprint'

// A route whose handler asks for the service the package registers.
class Probe {
  private readonly cache: { get: (key: string) => unknown, set: (key: string, value: unknown) => void }

  constructor ({ cache }: { cache: Probe['cache'] }) { this.cache = cache }

  handle (): object {
    this.cache.set('k', 1)
    return { value: this.cache.get('k') }
  }
}

const probe = defineRoute(Probe, { path: '/probe', method: 'GET', action: 'handle', isClass: true })

it('registers the cache service', async () => {
  const app = await createTestApp({
    modules: [defineStoneApp({ name: 'test' }, [routerBlueprint, cacheBlueprint]), probe]
  })
  const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/probe' }))
  expect(response.json()).toEqual({ value: 1 })
})`

/**
 * Extending: create a package or plugin.
 */
@Page(PATH, { layout: 'docs' })
export class PackagePlugin implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Create a package or plugin',
      description: 'Package a capability as a reusable Stone.js extension: a blueprint, providers, and the decorators or define* helpers consumers add.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Extending' title='Create a package or plugin' />
        <Lead>
          A Stone.js package bundles a capability so others can add it in one line. It is not a special
          artifact: it is a normal npm package that exports a blueprint (and usually some providers,
          decorators or services), plus the seams that let consumers wire it declaratively or
          imperatively.
        </Lead>

        <H2>The anatomy</H2>
        <p>
          A well-formed extension exports, at minimum, a blueprint that registers everything it needs.
          Optionally it ships decorators and <code>define*</code> helpers so consumers get both
          paradigms, and a service provider that does the actual wiring.
        </p>
        <PropsTable nameHeader='Export' rows={[
          { name: 'xxxBlueprint', type: 'blueprint', desc: 'The single entry point: registers providers, middleware, config defaults.' },
          { name: '@Xxx() decorator', type: 'declarative', desc: 'Optional: lets consumers enable the package with an annotation.' },
          { name: 'defineXxx(...)', type: 'imperative', desc: 'Optional: the define* twin, for the imperative paradigm.' },
          { name: 'XxxServiceProvider', type: 'provider', desc: 'Registers and boots the package’s services.' }
        ]} />

        <H3>A minimal blueprint</H3>
        <Code file='src/blueprint.ts'>{BLUEPRINT}</Code>

        <H3>The provider that wires it</H3>
        <Code file='src/CacheServiceProvider.ts'>{PROVIDER}</Code>

        <H3>The decorator you ship</H3>
        <p>
          The declarative entry point is a class decorator that hands your blueprint, plus the
          options the consumer passed, to <code>addBlueprint</code>. Wrap it with
          <code> classDecoratorLegacyWrapper</code>, as the framework does for its own, so it type-checks
          under the scaffold's <code>tsconfig</code> and runs with the stage-3 semantics the build uses.
          The rest of the mechanics are on <StoneLink to='/docs/extending/decorator'>Create a decorator</StoneLink>.
        </p>
        <Code file='src/Cache.ts'>{DECORATOR}</Code>

        <H2>How consumers add it</H2>
        <p>
          One line in the application, in the paradigm the consumer chose. The two forms produce the
          same configuration, <code>stone.cache.driver</code> is <code>redis</code> in both.
        </p>
        <CodeTabs file='app/Application.ts' decl={USE_DECL} imp={USE_IMP} />

        <H2>Test your extension</H2>
        <p>
          Test a package the way apps are tested: boot a real app with your blueprint and assert the
          behaviour it adds. A blueprint carries only your keys; the framework defaults come from an
          application module, so the smallest host is <code>defineStoneApp</code> with a name. Booting
          alone does not initialise the kernel: the first event does, and it fails with
          <code> The error handler for InitializationError is not provided</code> when no application
          module is there. The test client has one method, <code>send</code>, so assert through a route
          whose handler asks for your service, as a real consumer would.
        </p>
        <Code file='tests/cache.test.ts'>{TEST}</Code>

        <H2>Publishing</H2>
        <ul>
          <li>ESM only (<code>"type": "module"</code>), written in JavaScript or TypeScript, and shipping its type declarations either way.</li>
          <li>Declare <code>@stone-js/*</code> peers you build on; inside a workspace, use <code>workspace:*</code>.</li>
          <li>Own a config namespace under <code>stone.*</code> and document your keys.</li>
          <li>Publish under your scope (or propose it for <code>@stone-js/*</code>). It plugs in through its blueprint, beside first-party packages, with no privileged access.</li>
        </ul>

        <Callout kind='future' title='First-party has no special powers'>
          Every first-party extension is built exactly this way. A community package that exports a
          blueprint and a provider sits beside <code>@stone-js/auth</code> as an equal. That is the
          point of a core that never reaches out.
        </Callout>

        <SeeAlso links={[
          { title: 'Service providers', path: '/docs/di/providers' },
          { title: 'The Blueprint', path: '/docs/blueprint' },
          { title: 'Create a decorator', path: '/docs/extending/decorator' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}
