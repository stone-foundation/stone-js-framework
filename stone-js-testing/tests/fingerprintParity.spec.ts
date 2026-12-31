import { makeIncomingHttpEvent } from '../src/http'
import { makeIncomingBrowserEvent } from '../src/browser'

/**
 * A page rendered on a server and hydrated in a browser is one page seen from two ends, and the two
 * ends build their own event: an HTTP event on the server, a browser event in the browser. The server
 * stores the data it fetched under the HTTP event's fingerprint, and the browser looks it up under
 * its own. When the two strings differ, the lookup finds nothing and the page fetches again what it
 * was already sent, silently, on every page that carries a query string.
 *
 * They did differ once: the HTTP event keyed on the path alone, the browser event on the path and the
 * query. Each package pins its own formula to a literal; only a package that sees both can pin them to
 * each other, which is what this is. Real events, built by the same factories a test of an
 * application uses.
 */
describe('the fingerprint of an HTTP event and of a browser event', () => {
  it.each([
    '/',
    '/tasks',
    '/tasks?page=2',
    '/tasks?page=2&sort=name',
    '/tasks/42/comments?filter=open',
    '/東京',
    '/tâches?statut=terminé',
    '/a%20b?q=%C3%A9',
    '/tasks?page=2#details'
  ])('is the same string for the same page: %s', (url) => {
    const server = makeIncomingHttpEvent({ method: 'GET', url })
    const browser = makeIncomingBrowserEvent({ url })

    expect(browser.fingerprint()).toBe(server.fingerprint())
  })

  it('tells two pages apart on both sides, by their query', () => {
    expect(makeIncomingHttpEvent({ url: '/tasks?page=2' }).fingerprint())
      .not.toBe(makeIncomingHttpEvent({ url: '/tasks?page=3' }).fingerprint())
    expect(makeIncomingBrowserEvent({ url: '/tasks?page=2' }).fingerprint())
      .not.toBe(makeIncomingBrowserEvent({ url: '/tasks?page=3' }).fingerprint())
  })

  it('does not depend on the origin, so a server and a browser on different hosts still agree', () => {
    const server = makeIncomingHttpEvent({ url: 'http://internal-render:3000/tasks?page=2' })
    const browser = makeIncomingBrowserEvent({ url: 'https://example.com/tasks?page=2' })

    expect(browser.fingerprint()).toBe(server.fingerprint())
  })
})
