import { BROWSER_PLATFORM } from '@stone-js/browser-adapter'
import { buildAppComponent } from '@stone-js/use-react-core'
import { render, type queries, type RenderResult } from '@testing-library/react'
import { createTestApp, type TestAppOptions } from '@stone-js/testing'
import { makeIncomingBrowserEvent } from '@stone-js/testing/browser'
import { defineHookListener, mergeBlueprints, type IContainer } from '@stone-js/core'
import { createContext, createElement, isValidElement, useContext, type ReactElement, type ReactNode } from 'react'

/**
 * Options for {@link renderPage}: everything `createTestApp` takes, plus what the view sees.
 */
export interface RenderPageOptions extends TestAppOptions {
  /** The address the application is at when the view mounts. Defaults to `/`. */
  url?: string
  /** What `useData()` returns: the page data the route's loader would have produced. */
  data?: unknown
}

/** Where the element under test reaches the application's tree: through this slot, so `rerender` keeps the context. */
const Slot = createContext<ReactNode>(null)
const InSlot = (): ReactNode => useContext(Slot)

/**
 * Mount a view under the real Stone context, and return what Testing Library returns.
 *
 * The application boots in memory (`createTestApp`, so `bindings` substitutes a service and the
 * modules are discovered from `app/`), then `url` is dispatched through it, so the router has matched
 * a real route. The element is mounted inside the tree a page gets in production: the real container,
 * the real event, the real router, and the registered view providers. `useContainer()`, `useRouter()`,
 * `useEvent()`, `useRoute()`, `useData()`, `useService()` and `StoneLink` work as in the application.
 *
 * Dispatching `url` runs that route's own handler too, with your `bindings`. Route names come from the
 * application: a page declared without a `name` cannot be linked to by name.
 *
 * It ships no assertion, matcher or snapshot format: query the result with Testing Library.
 *
 * @param ui - The element to mount.
 * @param options - The application to boot, and what the view sees.
 * @returns The Testing Library render result.
 *
 * @example
 * ```tsx
 * const { getByRole } = await renderPage(<Welcome />, { url: '/notes/1', bindings: { notes: fakeNotes } })
 * ```
 */
export async function renderPage (ui: ReactElement, options: RenderPageOptions = {}): Promise<RenderResult> {
  if (!isValidElement(ui)) { throw new TypeError('renderPage(): pass a React element, for example renderPage(<Welcome />).') }

  const { url, data, ...app } = options
  const captured: { container?: IContainer } = {}
  // The container exists once the kernel is booted, and the first thing that sees it is this hook.
  const capture = defineHookListener((container: IContainer) => { captured.container = container }, { name: 'onHandlingEvent' })

  const client = await createTestApp({
    // A view renders in the browser context. Pass `platform` for an application that stacks others.
    platform: BROWSER_PLATFORM,
    ...app,
    // Merged, not replaced: a `blueprint` forced by the caller keeps working next to the hook.
    blueprint: mergeBlueprints(app.blueprint ?? {}, capture)
  })
  const event = makeIncomingBrowserEvent({ url })
  await client.send(event)

  if (captured.container === undefined) {
    throw new Error(`renderPage(): the application failed before it handled "${url ?? '/'}", so there is no context to mount into. The error it logged is the cause.`)
  }

  const tree = await buildAppComponent(event, captured.container, InSlot, undefined, data)

  return render<typeof queries>(ui, { wrapper: ({ children }) => createElement(Slot.Provider, { value: children }, tree) })
}
