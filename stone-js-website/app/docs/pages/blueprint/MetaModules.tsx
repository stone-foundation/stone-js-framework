import { JSX } from 'react'
import { Code } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent, StoneLink } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/blueprint/meta-modules'

/**
 * Blueprint & build: meta-modules and the define* family.
 */
@Page(PATH, { layout: 'docs' })
export class MetaModules implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Meta-modules & define*',
      description: 'The imperative model: define* helpers produce meta-modules, plain descriptors merged into the Blueprint, the exact equivalent of decorators.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Blueprint & build' title='Meta-modules & define*' />
        <Lead>
          The imperative paradigm is not a lesser path; it is the same destination reached with plain
          values. A <code>define*</code> helper wraps your module in a meta-module, a small descriptor
          the build phase merges into the Blueprint. It is exactly what a decorator produces, written
          by hand.
        </Lead>

        <H2>What a meta-module is</H2>
        <p>
          A meta-module is a descriptor: the module itself plus flags telling the builder how to treat
          it. Its shape is deliberately tiny.
        </p>
        <Code file='shape.ts'>{`interface MetaModule {
  module: unknown      // the class, factory or function
  isClass?: boolean    // treat module as a class
  isFactory?: boolean  // treat module as a factory (receives the container)
  // ...plus the options specific to each kind (alias, path, event, ...)
}`}</Code>

        <H2>The define* family</H2>
        <p>
          Each declarative decorator has an imperative twin. A helper takes the module and an options
          object. The options carry what the decorator would carry (an alias, an event name, a
          priority) and state the kind of the module when it is not a plain function:
          <code> isClass: true</code> for a class, <code>isFactory: true</code> for a factory.
        </p>
        <PropsTable nameHeader='Helper' rows={[
          { name: 'defineStoneApp(config, blueprints)', type: 'app', desc: 'The manifest (equivalent of @StoneApp).' },
          { name: 'defineService(mod, options)', type: 'service', desc: 'A service (equivalent of @Service).' },
          { name: 'defineServiceProvider(mod, options?)', type: 'provider', desc: 'A provider (equivalent of @Provider).' },
          { name: 'defineRoute(mod, options)', type: 'route', desc: 'One route, as a blueprint. The options are the route definition (path, method, ...) and the kind of the module.' },
          { name: 'defineRoutes(routes)', type: 'routes', desc: 'Several routes, as a blueprint. An entry is a pair [module, options] or a definition object (equivalent of @EventHandler + verbs).' },
          { name: 'defineEventHandler(mod, options?)', type: 'handler', desc: 'The handler of a route definition object: the module, its kind (isClass or isFactory) and, for a class, the action to call.' },
          { name: 'defineMiddleware(mod, options)', type: 'middleware', desc: 'Middleware (equivalent of @Middleware).' },
          { name: 'defineEventListener(mod, options)', type: 'listener', desc: 'An event listener (equivalent of @Listener).' },
          { name: 'defineErrorHandler(mod, options)', type: 'error handler', desc: 'An error handler (equivalent of @ErrorHandler).' },
          { name: 'defineLogger / defineBlueprintMiddleware / ...', type: 'various', desc: 'One helper per declarative decorator.' }
        ]} />

        <H3>Assembling an app imperatively</H3>
        <Code file='app/App.ts'>{`import { defineStoneApp, defineService } from '@stone-js/core'
import { defineRoutes, routerBlueprint } from '@stone-js/router'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'

const TaskService = () => ({ list: () => [/* ... */] })
const listTasks = ({ tasks }) => () => tasks.list()

export const App = defineStoneApp({ name: 'tasks' }, [
  routerBlueprint,
  nodeHttpAdapterBlueprint,
  defineService(TaskService, { alias: 'tasks', isFactory: true }),
  defineRoutes([[listTasks, { path: '/tasks', method: 'GET', isFactory: true }]])
])`}</Code>
        <p>
          <code>defineStoneApp</code> merges the blueprints of its list. <code>defineService</code>,
          <code> defineRoutes</code>, <code>defineMiddleware</code> and the other helpers return one,
          so they go in the list as they are, with no wrapper around them.
          {' '}<code>defineEventHandler</code> is the exception: it describes the handler of a route
          and goes inside a route definition.
        </p>

        <Callout kind='important' title='A route names the kind of its module'>
          The route helpers do not infer what the module is. A class needs <code>isClass: true</code>
          {' '}and the <code>action</code> to call, a factory needs <code>isFactory: true</code>, a
          plain function needs nothing. Forget the flag and nothing fails at boot: a class answers
          {' '}<code>500</code> at the first request, and a factory is called as if it were the handler
          and answers an empty <code>200</code>.{' '}
          <StoneLink to='/docs/routing/definitions'>Route definitions</StoneLink> shows the two shapes
          of a route.
        </Callout>

        <Callout kind='note' title='Same Blueprint, either way'>
          A decorator writes <code>stone.*</code> keys by introspection; a <code>define*</code> module
          writes the same keys explicitly. Once built, the Blueprint is identical and nothing
          downstream can tell which paradigm you used.
        </Callout>

        <SeeAlso links={[
          { title: 'The two paradigms', path: '/docs/foundations/paradigms' },
          { title: 'The Blueprint', path: '/docs/blueprint' },
          { title: 'The three forms', path: '/docs/foundations/forms' },
          { title: 'Route definitions', path: '/docs/routing/definitions' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}
