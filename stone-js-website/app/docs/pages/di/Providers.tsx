import { JSX } from 'react'
import { CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Principle, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/di/providers'

const DECL = `
import { Provider } from '@stone-js/core'

@Provider()
export class DataProvider {
  constructor ({ container, blueprint }) {
    this.container = container
    this.blueprint = blueprint
  }

  // Phase 1: declare bindings. Do not resolve here.
  register () {
    this.container.singleton('db', () => new Db(this.blueprint.get('stone.db')))
    this.container.alias('db', ['database'])
  }

  // Phase 2: everything is registered; resolving is now safe.
  async boot () {
    await this.container.make('db').connect()
  }

  // Optional: skip this provider in contexts where it does not apply.
  mustSkip () {
    return this.blueprint.get('stone.db') === undefined
  }
}
`

const IMP = `
import { defineServiceProvider } from '@stone-js/core'

const DataProvider = ({ container, blueprint }) => ({
  register () {
    container.singleton('db', () => new Db(blueprint.get('stone.db')))
    container.alias('db', ['database'])
  },
  async boot () {
    await container.make('db').connect()
  },
  mustSkip () {
    return blueprint.get('stone.db') === undefined
  }
})

// One export per module: the build collects each export, not the contents of an array.
export const dataProvider = defineServiceProvider(DataProvider, { isFactory: true })
`

const CACHE_DECL = `
import { Configuration, IBlueprint } from '@stone-js/core'

@Configuration()
export class CacheConfiguration {
  configure (blueprint: IBlueprint): void {
    // The store is chosen, and the application knows what it chose.
    blueprint.set('stone.cache', {
      default: 'shared',
      stores: [{ name: 'shared', driver: 'redis', url: process.env.REDIS_URL }]
    })
  }
}
`

const CACHE_IMP = `
import { defineConfig, IBlueprint } from '@stone-js/core'

export const CacheConfiguration = defineConfig((blueprint: IBlueprint) => {
  // The store is chosen, and the application knows what it chose.
  blueprint.set('stone.cache', {
    default: 'shared',
    stores: [{ name: 'shared', driver: 'redis', url: process.env.REDIS_URL }]
  })
})
`

const LIMIT_DECL = `
import { Configuration, IBlueprint } from '@stone-js/core'

@Configuration()
export class RateLimitConfiguration {
  configure (blueprint: IBlueprint): void {
    blueprint.set('stone.rateLimit', {
      default: 'table',
      limiters: [{ name: 'table', factory: () => ({
        hit: async (key: string, limit: number, windowMs: number) => await countInMyTable(key, limit, windowMs)
      }) }]
    })
  }
}
`

const LIMIT_IMP = `
import { defineConfig, IBlueprint } from '@stone-js/core'

export const RateLimitConfiguration = defineConfig((blueprint: IBlueprint) => {
  blueprint.set('stone.rateLimit', {
    default: 'table',
    limiters: [{ name: 'table', factory: () => ({
      hit: async (key: string, limit: number, windowMs: number) => await countInMyTable(key, limit, windowMs)
    }) }]
  })
})
`

/**
 * DI: service providers.
 */
@Page(PATH, { layout: 'docs' })
export class Providers implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Service providers',
      description: 'The unit that registers services into the container and boots them in order: how adapters, extensions and your own modules attach.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Dependency injection' title='Service providers' />
        <Lead>
          A provider is how a capability enters the app. It registers bindings, then boots them once
          everything is registered. Every adapter and extension is, underneath, a provider, and your
          own modules attach through the same seam.
        </Lead>

        <H2>Register, then boot</H2>
        <p>
          The two phases must stay separate. <code>register()</code> only declares bindings and must
          not resolve anything, because other providers may not have registered yet. Once all have,
          the kernel calls each <code>boot()</code>, where resolving is safe.
        </p>
        <CodeTabs file='app/DataProvider.ts' decl={DECL} imp={IMP} />

        <H2>The provider contract</H2>
        <PropsTable nameHeader='Member' rows={[
          { name: 'register()', type: '() => void', desc: 'Declare bindings only. Never resolve here.' },
          { name: 'boot()', type: '() => Promiseable<void>', desc: 'Run once all providers have registered; resolving is safe.' },
          { name: 'mustSkip()', type: '() => Promiseable<boolean>', desc: 'Return true to skip this provider in a context it does not apply to.' }
        ]} />

        <H3>Providers forbid the function form</H3>
        <p>
          A provider always needs the container to register into it, so it must be a class or a
          factory, never a plain function. This is the one place the three forms are restricted, and
          the restriction is just the definition of what a provider is.
        </p>

        <H2>State that must outlive the event</H2>
        <p>
          The container is an execution context: it is created for one event and thrown away with it,
          and every provider registers again with the next one. That is deliberate, it is what makes
          an event's work isolated from the next event's, and on a function-as-a-service platform it
          is simply the truth: a cold start restarts everything.
        </p>
        <Callout kind='important' title='A provider runs again for every event'>
          <p>
            Anything a provider builds is rebuilt with it. Two shipped modules learnt this the hard
            way: a rate limiter that refused nothing and a cache that never returned a hit, both
            silent, both with a green test suite, because a test builds the thing once.
          </p>
        </Callout>
        <p>
          The answer is not to hold state somewhere the framework owns. There is no such place, on
          purpose, and one would be wrong anyway: on serverless it would be per warm container, so a
          count would be wrong, unshared and reset unpredictably, while looking correct in
          development.
        </p>
        <Principle
          principle={
            <p>
              The framework keeps nothing between events. What must outlive one belongs to a
              <strong> store</strong>, because a store is the persistence boundary, and choosing it is
              choosing where the state is kept.
            </p>
          }
          incarnation={
            <p>
              A driver holds its own backing: a database, Redis, or the in-memory store, which is the
              reference implementation of that boundary and honest about being one process wide.
              Providers, managers and everything else are rebuilt per event.
            </p>
          }
        />
        <CodeTabs file='app/configurations/CacheConfiguration.ts' decl={CACHE_DECL} imp={CACHE_IMP} />
        <p>
          Your own store plugs into the same seam, and it holds whatever it needs to hold, in the
          place your deployment can actually share:
        </p>
        <CodeTabs file='app/configurations/RateLimitConfiguration.ts' decl={LIMIT_DECL} imp={LIMIT_IMP} />
        <Callout kind='note' title='The memory driver is one process wide'>
          It is the right choice for a single server and for tests, and it is not a shared limit or a
          shared cache anywhere else. On serverless each instance keeps its own, so it resets on every
          cold start and every new instance starts again from nothing.
        </Callout>

        <Callout kind='future' title='This is how the ecosystem attaches'>
          When you stack <code>@NodeHttp()</code> or add <code>@stone-js/auth</code>, you are adding
          providers that register their services and boot them, through the same contract your own
          providers use. The core needs no knowledge of any of them; they attach, it does not reach
          out.
        </Callout>

        <SeeAlso links={[
          { title: 'The container', path: '/docs/di' },
          { title: 'Services', path: '/docs/di/services' },
          { title: 'Blueprint middleware', path: '/docs/blueprint/middleware' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}
