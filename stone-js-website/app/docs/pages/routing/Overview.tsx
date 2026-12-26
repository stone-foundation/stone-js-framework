import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, Callout, Aphorism, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/routing'

const DECL = `
import { EventHandler, Get, Post } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'

@EventHandler('/tasks')                 // a controller: a base path + its routes
export class TaskController {
  constructor ({ tasks }: { tasks: TaskService }) { this.tasks = tasks }

  @Get('/')                             // GET /tasks
  list (event: IncomingHttpEvent) { return this.tasks.list() }

  @Post('/', { name: 'tasks.create' })  // POST /tasks, a named route
  create (event: IncomingHttpEvent) { return this.tasks.add(event.get<string>('title')) }
}
`

const IMP = `
import { defineRoutes } from '@stone-js/router'

// A factory receives the container and returns the handler.
const listTasks = ({ tasks }) => () => tasks.list()
const createTask = ({ tasks }) => (event) => tasks.add(event.get('title'))

export const routes = defineRoutes([
  [listTasks,  { isFactory: true, path: '/tasks', method: 'GET' }],
  [createTask, { isFactory: true, path: '/tasks', method: 'POST', name: 'tasks.create' }]
])
`

const ENABLE_DECL = `
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { NodeHttp } from '@stone-js/node-http-adapter'

@Routing()                     // the router becomes the app's event handler
@NodeHttp({ default: true })   // an adapter to run it on
@StoneApp({ name: 'tasks' })
export class Application {}
`

const ENABLE_IMP = `
import { defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { nodeHttpAdapterBlueprint } from '@stone-js/node-http-adapter'

export const App = defineStoneApp(
  { name: 'tasks' },
  [routerBlueprint, nodeHttpAdapterBlueprint]
)
`

const GROW_LAYOUT = `
app/
  Application.ts     the application, no JSX
  pages/
    HomePage.tsx     views, loaded on demand`

// What the build gives when a view file still holds the application declaration, per paradigm.
// Both outputs come from a real build of a basic starter with the router added.
const GROW_BUILD_DECL = `
$ stone build
✖ App-level configuration must live in a .ts file, not a .tsx file.
Lazy views are on (detected from router usage). The following .tsx file(s) contain app-level decorators (e.g. @StoneApp, @Browser, @UseReact):
  app/Application.tsx
Move the app-level configuration to a .ts file so it is eagerly loaded.
You can also set lazy: false in your configuration to disable lazy views entirely.`

const GROW_BUILD_IMP = `
$ stone build
✔ React application built successfully

# The build check looks for decorators, so it does not see this file.
# The failure is in the browser console, where the application never starts:
[Stone.js] Failed to start the application. [IntegrationError], Message: "No adapter resolver provided. Ensure that a valid adapter resolver is configured under "stone.adapter.resolver" in the blueprint configuration."`

/**
 * Routing: overview and section map.
 */
@Page(PATH, { layout: 'docs' })
export class Overview implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Routing overview',
      description: 'One universal router maps intentions to handlers, the same way on the server, the edge and the browser. Start here, then go deep.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Routing' title='Routing' />
        <Lead>
          A router maps an intention to the code that answers it. Stone.js has one router, and it
          behaves identically wherever the app runs: the routes you write for a Node service are the
          routes that drive navigation in the browser. This section covers it end to end.
        </Lead>

        <H2>The mental model</H2>
        <p>
          Every route is a pairing: a way to recognise an intention (a method and a path pattern) and
          a handler to run when it matches. The handler reads values off the event and returns data;
          it never touches a platform request object. That is what keeps the same routes valid across
          every context.
        </p>
        <Aphorism>A route names an intention. A handler answers it. Everything else in this section is detail on those two.</Aphorism>

        <H2>Install and enable it</H2>
        <p>
          Routing is a module, so it has to be enabled on the application before any route runs. Add
          its decorator, or hand its blueprint to the manifest, alongside an adapter to run it on.
          Without this step the routes below are collected and never matched.
        </p>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/router`}</Code>
        <CodeTabs file='app/Application.ts' decl={ENABLE_DECL} imp={ENABLE_IMP} />

        <H2>Growing a single-file app</H2>
        <p>
          The <code>basic-react-*</code> starters keep the whole application in one file,
          <code> app/Application.tsx</code>, and have no router: without one, the application is its
          own page. That is deliberate, and it is the shortest way to start. When you add the router,
          split the file by kind:
        </p>
        <Code file='app/' lang='text'>{GROW_LAYOUT}</Code>
        <Callout kind='important' title='The convention'>
          <strong>Declarations in a <code>.ts</code> file, views in <code>.tsx</code>.</strong> The
          application's own declarations (the application itself, its adapters, the React view
          engine, configuration and providers) belong in a file without JSX, and <code>.tsx</code> is
          for views. In a JavaScript project the split is <code>.js</code> and <code>.jsx</code>. The
          reason is code splitting: views are cut into chunks that load on demand (lazy views, which
          are on by default), while the application has to be there at startup, and a file without
          JSX always is.
        </Callout>
        <p>
          This is a recommended layout, not a hard rule, and the build backs it up in part
          (<a href='https://github.com/stone-foundation/stone-js-framework/issues/125' target='_blank' rel='noopener noreferrer'>#125</a>).
          Lazy views are on by default (<code>lazy</code> is <code>true</code>), whether or not your
          code uses the router. A view file that still holds the application declaration then gives
          you the result below, which depends on how you declared it:
        </p>
        <CodeTabs file='terminal' lang='text' decl={GROW_BUILD_DECL} imp={GROW_BUILD_IMP} />
        <p>
          The first line of that message says <em>detected from router usage</em>. That wording is
          the CLI's and it is out of date: nothing is detected, the default applies, and the same
          build of a single-file application without a router prints it too.
        </p>
        <p>
          <code>stone dev</code> loads everything under <code>app/</code>, so it never shows the
          problem: only <code>stone build</code> does. If you would rather keep a single file, set
          <code> lazy: false</code> in <code>stone.config.mjs</code>, as the basic starters do: the
          router works, and views are simply not code-split.
        </p>

        <H2>Define a route</H2>
        <p>
          Group related routes under a controller with a base path, then bind methods to verbs and
          sub-paths. Both paradigms produce the same routes.
        </p>
        <CodeTabs file='app/Tasks.ts' decl={DECL} imp={IMP} />

        <H2>What the section covers</H2>
        <p>
          Routing is large, so it is split into focused pages. Read them in order for a full tour, or
          jump to what you need:
        </p>
        <SeeAlso links={[
          { title: 'Route definitions', path: '/docs/routing/definitions' },
          { title: 'Parameters & constraints', path: '/docs/routing/parameters' },
          { title: 'Query & body', path: '/docs/routing/query-body' },
          { title: 'Model binding', path: '/docs/routing/binding' },
          { title: 'Groups & prefixes', path: '/docs/routing/groups' },
          { title: 'Named routes & URL generation', path: '/docs/routing/names' },
          { title: 'Route middleware', path: '/docs/routing/middleware' },
          { title: 'Redirects & responses', path: '/docs/routing/redirects' },
          { title: 'Matching & precedence', path: '/docs/routing/matching' },
          { title: 'Misc: fallback, current route, useRouter', path: '/docs/routing/misc' }
        ]} />

        <Callout kind='note' title='Enable the router'>
          Every page in this section assumes the router is enabled, as shown above. A route that is
          declared but never matched is almost always a router that was never added to the manifest.
        </Callout>

        <Pager {...siblings(PATH)} />
      </>
    )
  }
}
