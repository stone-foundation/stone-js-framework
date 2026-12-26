import { JSX } from 'react'
import { RouteEvent } from '@stone-js/router'
import { act, render } from '@testing-library/react'
import { StoneContext } from '../src/StoneContext'
import { useLink, LinkTarget } from '../src/link'
import { usePathname, useRoute } from '../src/hooks'

/**
 * A walk through several navigations, seen from a layout that stays mounted.
 *
 * Every other suite in this package renders a link once, with a router whose `on` is a `vi.fn()`
 * that never emits, so what a link says after the application has navigated was never exercised.
 * It matters because a layout is mounted once, with the first event of the page, and the router then
 * navigates underneath it: the context a layout holds never changes, only what the router announces
 * does.
 *
 * This reproduces what `Router.runRoute` really does, in its order. The `ROUTED` event leaves
 * first, carrying the incoming event and the route. The route's parameters are bound only afterwards,
 * and a route is one object per declaration, so the same one is reused by every navigation that
 * lands on it and its `params` throw until the first bind.
 */
const generate = vi.fn((options: any) => {
  if (options.name === 'home') return '/'
  if (options.name === 'about') return '/about'
  if (options.name === 'notes.show' && options.withDomain === true) return `https://example.com/notes/${String(options.params?.id)}?x=1#top`
  if (options.name === 'site' && options.withDomain === true) return 'https://example.com'
  if (options.name === 'notes.show') return `/notes/${String(options.params?.id)}${options.query !== undefined ? '?x=1' : ''}`
  throw new Error(`no route named ${String(options.name)}`)
})

/** A route as the router has it: one object, parameters only once an event is bound to it. */
const route = (name: string): any => {
  let bound: Record<string, unknown> | undefined
  return {
    getOption: (key: string) => (key === 'name' ? name : undefined),
    get params () {
      if (bound === undefined) throw new Error('Event is not bound')
      return bound
    },
    bind: (params: Record<string, unknown>) => { bound = params }
  }
}

const routes = { home: route('home'), about: route('about'), notes: route('notes.show') }

const listeners = new Set<(event: RouteEvent) => void>()
let current: any

const router = {
  generate,
  navigate: vi.fn(),
  getCurrentRoute: () => current,
  on: (_type: string, listener: (event: RouteEvent) => void) => { listeners.add(listener) },
  off: (_type: string, listener: (event: RouteEvent) => void) => { listeners.delete(listener) }
}

/** What the router does for one navigation: announce first, bind afterwards. */
const navigateTo = async (pathname: string, target: any, params: Record<string, unknown> = {}): Promise<void> => {
  await act(async () => {
    current = target
    const routed = RouteEvent.create({ type: RouteEvent.ROUTED, source: router, metadata: { event: { pathname }, route: target } })
    listeners.forEach((listener) => { listener(routed) })
    await Promise.resolve()
    target.bind(params)
  })
}

const Link = ({ label, ...target }: LinkTarget & { label: string }): JSX.Element => {
  const { href, isCurrent } = useLink(target)

  return <a href={href} aria-current={isCurrent ? 'page' : undefined}>{label}</a>
}

const Probe = (): JSX.Element => {
  const where = usePathname()
  const matched = useRoute()

  return <output data-path={where} data-name={matched?.getOption('name')} />
}

/** The layout: mounted once, with the first event of the page, and never given another. */
const mount = (firstPathname: string, first: any): ReturnType<typeof render> => {
  current = first
  const firstEvent = { pathname: firstPathname }

  return render(
    <StoneContext.Provider value={{
      container: { has: () => false, make: (key: string) => (key === 'router' ? router : undefined) },
      event: firstEvent
    } as any}>
      <nav>
        <Link label='Home' href='/' />
        <Link label='About' href='/about' />
        <Link label='Note 1' name='notes.show' params={{ id: 1 }} />
        <Link label='Note 2' name='notes.show' params={{ id: 2 }} />
        <Link label='Notes' name='notes.show' />
        <Link label='Notes with a query' name='notes.show' params={{ id: 2 }} query={{ x: 1 }} />
        <Link label='Notes with a domain' name='notes.show' params={{ id: 2 }} withDomain />
      </nav>
      <Probe />
    </StoneContext.Provider>
  )
}

const marked = (container: HTMLElement): string[] =>
  Array.from(container.querySelectorAll('a[aria-current]')).map((a) => a.textContent ?? '')

beforeEach(() => {
  listeners.clear()
  routes.notes = route('notes.show')
  vi.clearAllMocks()
  routes.home.bind({})
  routes.about.bind({})
})

describe('a link in a layout that stays mounted while the application navigates', () => {
  it('marks the page the application is on, for a raw address, after each navigation', async () => {
    const { container } = mount('/', routes.home)

    expect(marked(container)).toEqual(['Home'])

    await navigateTo('/about', routes.about)
    expect(marked(container)).toEqual(['About'])

    await navigateTo('/', routes.home)
    expect(marked(container)).toEqual(['Home'])
  })

  it('follows a named link to another note on the same route, which is one route object throughout', async () => {
    routes.notes.bind({ id: '1' })
    const { container } = mount('/notes/1', routes.notes)

    expect(marked(container)).toEqual(['Note 1', 'Notes'])

    // The links with a query and with a domain point at `/notes/2` as well: neither makes it another page.
    await navigateTo('/notes/2', routes.notes, { id: '2' })
    expect(marked(container)).toEqual(['Note 2', 'Notes', 'Notes with a query', 'Notes with a domain'])

    await navigateTo('/notes/1', routes.notes, { id: '1' })
    expect(marked(container)).toEqual(['Note 1', 'Notes'])
  })

  it('stops marking a named link once the application is on another route', async () => {
    routes.notes.bind({ id: '1' })
    const { container } = mount('/notes/1', routes.notes)

    await navigateTo('/about', routes.about)

    expect(marked(container)).toEqual(['About'])
  })

  it('compares a link that names parameters by where it points, whatever its query and hash', async () => {
    routes.notes.bind({ id: '2' })
    const { container } = mount('/notes/2', routes.notes)

    expect(marked(container)).toEqual(['Note 2', 'Notes', 'Notes with a query', 'Notes with a domain'])
  })

  it('stops listening when the layout is unmounted', () => {
    const { unmount } = mount('/', routes.home)
    expect(listeners.size).toBeGreaterThan(0)

    unmount()

    expect(listeners.size).toBe(0)
  })
})

describe('a link that carries its domain', () => {
  it('is compared by the path it points at, and a bare domain is the root', () => {
    const site = route('site')
    site.bind({})
    current = site
    const Bare = (): JSX.Element => {
      const { isCurrent } = useLink({ name: 'site', withDomain: true, params: { id: 0 } })
      return <i data-current={String(isCurrent)} />
    }

    const { container } = render(
      <StoneContext.Provider value={{
        container: { has: () => false, make: () => router },
        event: { pathname: '/' }
      } as any}>
        <Bare />
      </StoneContext.Provider>
    )

    expect((container.querySelector('i') as HTMLElement).dataset.current).toBe('true')
  })
})

describe('the current location, for a component that wants it', () => {
  it('does not render again when the router announces the address it is already on', async () => {
    let renders = 0
    const Counting = (): JSX.Element => { usePathname(); renders++; return <span /> }
    current = routes.home
    render(
      <StoneContext.Provider value={{
        container: { has: () => false, make: () => router },
        event: { pathname: '/' }
      } as any}>
        <Counting />
      </StoneContext.Provider>
    )
    const before = renders

    await navigateTo('/', routes.home)

    expect(renders).toBe(before)
  })

  it('usePathname and useRoute follow every navigation, including one that lands on the same route', async () => {
    routes.notes.bind({ id: '1' })
    const { container } = mount('/notes/1', routes.notes)
    const probe = (): DOMStringMap => (container.querySelector('output') as HTMLElement).dataset

    expect(probe()).toMatchObject({ path: '/notes/1', name: 'notes.show' })

    await navigateTo('/notes/2', routes.notes, { id: '2' })
    expect(probe()).toMatchObject({ path: '/notes/2', name: 'notes.show' })

    await navigateTo('/about', routes.about)
    expect(probe()).toMatchObject({ path: '/about', name: 'about' })
  })
})
