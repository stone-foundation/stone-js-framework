import { createElement } from 'react'
import { LogLevel } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { definePage, ReactIncomingEvent } from '@stone-js/use-react-core'
import { browserAdapterBlueprint } from '@stone-js/browser-adapter'
import { defineStoneReactApp } from '../../src/blueprint/BlueprintUtils'
// The browser flavour of the view engine: what `@stone-js/use-react` resolves to under a DOM, and what
// makes the application render the page it routed to.
import '../../src/browser/options/BrowserUseReactBlueprint'

/** A page whose only job is to exist: the harness mounts views, it does not need their content. */
const page = (path: string, name?: string, domain?: string): ReturnType<typeof definePage> =>
  definePage(() => ({ render: () => createElement('main', null, path) }), { path, name, domain })

/** A page with a loader: `handle` runs when the application is at its address, and says so to `audit`. */
const audited = (path: string): ReturnType<typeof definePage> =>
  definePage(({ audit }: { audit: string[] }) => ({
    handle: (event: ReactIncomingEvent) => { audit.push(event.pathname) },
    render: () => createElement('main', null, path)
  }), { path, name: 'audited' })

/**
 * A small, real application: the React view engine, the router, the browser adapter, and a handful
 * of routes, logging from `warn` up so a view that reports a mistake is heard. `/docs` lives on its
 * own domain. `/unnamed` is declared without a `name` on purpose: a name is the application's to give.
 */
export const modules = [
  defineStoneReactApp({ name: 'HarnessApp', logger: { level: LogLevel.WARN } }, [routerBlueprint, browserAdapterBlueprint]),
  page('/', 'home'),
  page('/about', 'about'),
  page('/notes', 'notes.index'),
  page('/notes/:id', 'notes.show'),
  audited('/audited'),
  page('/docs', 'docs', 'stonejs.dev'),
  page('/unnamed')
]
