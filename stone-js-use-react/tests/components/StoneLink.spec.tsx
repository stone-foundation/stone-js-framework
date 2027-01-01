import { JSX } from 'react'
import { Logger } from '@stone-js/core'
import { fireEvent, screen } from '@testing-library/react'
import { renderPage } from '../../src/testing'
import { modules } from '../testing/fixtures'
import { StoneLink } from '../../src/components/StoneLink'

/**
 * The link is tested the way an application meets it: inside the real context, with the real router,
 * the application's own routes, and the History API doing the navigating. Nothing is stubbed, so
 * what these tests pin is what a page gets.
 */
const mount = async (ui: JSX.Element, url?: string): Promise<HTMLElement> => {
  await renderPage(ui, { modules, url })

  return screen.getByRole('link')
}

/**
 * Click a link and say whether the browser was left to follow it.
 *
 * The click is read once the application had its say, then cancelled, so jsdom does not try to load
 * another document: it cannot, and says so on the console.
 */
const leavesTheClickToTheBrowser = (link: HTMLElement, init?: MouseEventInit): boolean => {
  let prevented = true
  const observe = (event: Event): void => { prevented = event.defaultPrevented; event.preventDefault() }

  document.addEventListener('click', observe, { once: true })
  fireEvent.click(link, init)

  return !prevented
}

beforeEach(() => {
  window.history.replaceState({}, '', '/')
})

describe('StoneLink', () => {
  it('has no `defaultNav` prop: it never did anything, and an unknown prop would land on the anchor', async () => {
    // The type is the contract here. `defaultNav` used to compile and then be spread onto the DOM
    // element as an attribute nobody reads; it is gone, and the compiler now says so.
    // @ts-expect-error `defaultNav` is not a StoneLink prop
    const link = await mount(<StoneLink href='https://example.com' defaultNav>External</StoneLink>)

    expect(link.getAttribute('href')).toBe('https://example.com')
  })

  it('renders an external link', async () => {
    const link = await mount(<StoneLink href='https://example.com' external>External</StoneLink>)

    expect(link.textContent).toBe('External')
    expect(link.getAttribute('href')).toBe('https://example.com')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    expect(link.getAttribute('target')).toBe('_blank')
  })

  it('renders an internal link', async () => {
    const link = await mount(<StoneLink to='/home'>Home</StoneLink>)

    expect(link.textContent).toBe('Home')
    expect(link.getAttribute('href')).toBe('/home')
  })

  it('navigates through the router on click, and the browser history follows', async () => {
    const link = await mount(<StoneLink to='/about'>About</StoneLink>)

    // Handled in-app, so the browser must not follow the anchor itself.
    expect(leavesTheClickToTheBrowser(link)).toBe(false)
    expect(window.location.pathname).toBe('/about')
  })

  it('does not intercept modified clicks (open in new tab keeps working)', async () => {
    const link = await mount(<StoneLink to='/about'>About</StoneLink>)

    expect(leavesTheClickToTheBrowser(link, { metaKey: true })).toBe(true)
    expect(window.location.pathname).toBe('/')
  })

  it('still navigates in-app for a link that targets its own window', async () => {
    const link = await mount(<StoneLink to='/about' target='_self'>About</StoneLink>)

    expect(leavesTheClickToTheBrowser(link)).toBe(false)
    expect(window.location.pathname).toBe('/about')
  })

  it('leaves a link that targets another window to the browser', async () => {
    const link = await mount(<StoneLink to='/about' target='_blank'>About</StoneLink>)

    expect(leavesTheClickToTheBrowser(link)).toBe(true)
    expect(window.location.pathname).toBe('/')
  })

  it('generates the address when `to` names a route', async () => {
    const link = await mount(<StoneLink to={{ name: 'notes.show', params: { id: '1' } }}>Note</StoneLink>)

    expect(link.getAttribute('href')).toBe('/notes/1')
  })

  it('respects noRel prop', async () => {
    const link = await mount(<StoneLink href='https://no-rel.com' noRel>NoRel</StoneLink>)

    expect(link.getAttribute('rel')).toBeNull()
  })

  it('calls user onClick before navigation', async () => {
    const seen: string[] = []
    const link = await mount(<StoneLink to='/about' onClick={() => seen.push(window.location.pathname)}>About</StoneLink>)

    fireEvent.click(link)

    expect(seen).toEqual(['/'])
    expect(window.location.pathname).toBe('/about')
  })

  it('does not navigate if event is prevented', async () => {
    const link = await mount(<StoneLink to='/about' onClick={(e) => e.preventDefault()}>About</StoneLink>)

    fireEvent.click(link)

    expect(window.location.pathname).toBe('/')
  })

  it('applies selected class when route matches', async () => {
    const link = await mount(<StoneLink to='/about'>About</StoneLink>, '/about')

    expect(link.className).toContain('selected')
  })

  it('sets aria-current only when selected', async () => {
    const link = await mount(<StoneLink to='/about'>About</StoneLink>, '/about')

    expect(link.getAttribute('aria-current')).toBe('page')
  })

  it('does not set aria-current when not selected', async () => {
    const link = await mount(<StoneLink to='/home'>Home</StoneLink>, '/about')

    expect(link.getAttribute('aria-current')).toBeNull()
  })

  it('logs a warning when nothing says where the link points', async () => {
    const warnSpy = vi.spyOn(Logger, 'warn').mockImplementation(() => {})

    // @ts-expect-error - testing purpose
    await mount(<StoneLink>Missing</StoneLink>)

    expect(warnSpy).toHaveBeenCalledWith('StoneLink: missing "name", "href" or "to"')

    warnSpy.mockRestore()
  })
})

describe('a link that names its route', () => {
  it('generates its address through the router, from the name and the parameters', async () => {
    // The form to prefer: the router owns the shape of every path, so a link that names a route
    // cannot go stale the day that path changes. And the generation is the router's, so a link and a
    // redirect built from the same name cannot disagree.
    const link = await mount(<StoneLink name='notes.show' params={{ id: 42 }}>Read it</StoneLink>)

    expect(link.getAttribute('href')).toBe('/notes/42')
  })

  it('passes everything `generate` accepts, not only the parameters', async () => {
    const link = await mount(<StoneLink name='notes.index' query={{ page: 2 }} hash='top'>Page 2</StoneLink>)

    expect(link.getAttribute('href')).toBe('/notes?page=2#top')
  })

  it('carries the protocol and the domain when asked to', async () => {
    const link = await mount(<StoneLink name='docs' protocol='https' withDomain>Docs</StoneLink>)

    expect(link.getAttribute('href')).toBe('https://stonejs.dev/docs')
  })

  it('navigates by name, so the router generates the path once', async () => {
    const link = await mount(<StoneLink name='notes.show' params={{ id: 7 }}>Read it</StoneLink>)

    fireEvent.click(link)

    expect(window.location.pathname).toBe('/notes/7')
  })

  it('is marked current by its route name, not by comparing a path to a pattern', async () => {
    // What used to be broken for every parameterised route: the selected class compared the
    // generated `/notes/42` against the current route's pattern `/notes/:id`, which are never equal,
    // so a link to a route with a parameter was never highlighted.
    const link = await mount(<StoneLink name='notes.show' params={{ id: 42 }} selectedClass='on'>Read it</StoneLink>, '/notes/42')

    expect(link.className).toContain('on')
    expect(link.getAttribute('aria-current')).toBe('page')
  })

  it('is not current when the same route is displayed with other parameters', async () => {
    const link = await mount(<StoneLink name='notes.show' params={{ id: 42 }} selectedClass='on'>Read it</StoneLink>, '/notes/7')

    expect(link.className).not.toContain('on')
    expect(link.getAttribute('aria-current')).toBeNull()
  })

  it('renders inert and says which name it could not resolve', async () => {
    // A mistyped name must not take the page down: the link renders pointing nowhere, and says which
    // name could not be resolved.
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const link = await mount(<StoneLink name='nope'>Nowhere</StoneLink>)

    expect(link.getAttribute('href')).toBe('#')
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("no route is named 'nope'"))

    warnSpy.mockRestore()
  })

  it('cannot point at a page declared without a name: that name is the application\'s to give', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const link = await mount(<StoneLink name='unnamed'>Unnamed</StoneLink>)

    expect(link.getAttribute('href')).toBe('#')

    warnSpy.mockRestore()
  })
})
