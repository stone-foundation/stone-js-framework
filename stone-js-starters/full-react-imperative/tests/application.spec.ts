import { AddressInfo } from 'node:net'
import { createServer, Server } from 'node:http'
import { createElement } from 'react'
import { definePage } from '@stone-js/use-react'
import { createTestApp, discoverAppModules } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { ISecurityService } from '../app/services/contracts/ISecurityService'

/**
 * The whole application, booted in memory and asked real questions.
 *
 * Nothing is mocked and nothing is listed: `createTestApp()` discovers `app/**`, and each event goes
 * through the same kernel production runs. If this passes the application works; if it fails the
 * application is broken.
 *
 * This starter is a timeline: a React client of an API that it does not ship. Its home, login and
 * register pages are public, every other page is behind `AuthMiddleware`, and the pages read their
 * data from the API with the visitor's bearer token. So the suite asks what a visitor would ask (what
 * the home page says about the timeline, who is sent to the login page, what a signed-in user sees),
 * and the API is a small real HTTP server started on a free port and handed to the application
 * through `API_BASE_URL`. The framework itself is never replaced.
 */

const users = [
  { id: 1, name: 'Ada Lovelace', email: 'ada@example.com', avatar: '', createdAt: 1700000000000 },
  { id: 2, name: 'Grace Hopper', email: 'grace@example.com', avatar: '', createdAt: 1700000000000 }
]

const posts = [
  { id: 7, title: 'Hello from the API', content: 'First.', authorId: 1, author: users[0], createdAt: 1700000000000, updatedAt: 1700000000000 },
  { id: 8, title: 'Second post', content: 'Second.', authorId: 2, author: users[1], createdAt: 1700000000000, updatedAt: 1700000000000 }
]

/** What the API was asked since the last test: method, url and the `Authorization` header. */
const received: Array<{ method?: string, url?: string, authorization?: string }> = []

/** The body of the last request the API received, as text. */
let lastBody = ''

/** When set, the API answers this status to everything, as an API that is down, refuses or fails would. */
let apiStatus: number | undefined

let api: Server

beforeAll(async () => {
  api = createServer((request, response) => {
    received.push({ method: request.method, url: request.url, authorization: request.headers.authorization })
    response.setHeader('Content-Type', 'application/json')

    if (apiStatus !== undefined) {
      response.statusCode = apiStatus
      return response.end('{}')
    }

    const url = request.url ?? ''

    // The API changes a password with `POST /change-password`. Any other method is a route it does not have.
    if (request.method === 'POST' && url === '/change-password') {
      lastBody = ''
      request.on('data', (chunk) => { lastBody += String(chunk) })
      request.on('end', () => {
        response.statusCode = 204
        response.end()
      })
      return
    }

    const user = users.find((candidate) => url === `/users/${candidate.id}`)
    const post = posts.find((candidate) => url === `/posts/${candidate.id}`)

    if (url.startsWith('/users/me')) return response.end(JSON.stringify(users[0]))
    if (user !== undefined) return response.end(JSON.stringify(user))
    if (url.startsWith('/users')) return response.end(JSON.stringify(users))
    if (post !== undefined) return response.end(JSON.stringify(post))
    if (url === '/posts' || url.startsWith('/posts?')) return response.end(JSON.stringify(posts))

    response.statusCode = 404
    response.end('{}')
  })

  await new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve))
  // Read by `AppConfig` while the application boots, so it must be set before `createTestApp()`.
  process.env.API_BASE_URL = `http://127.0.0.1:${String((api.address() as AddressInfo).port)}`
})

afterAll(async () => {
  delete process.env.API_BASE_URL
  api.closeAllConnections()
  await new Promise<void>((resolve) => api.close(() => resolve()))
})

beforeEach(() => {
  apiStatus = undefined
  lastBody = ''
  received.length = 0
})

/** A GET request carrying the `token` cookie the login flow stores, valid for `expiresIn` seconds. */
const getAs = (url: string, token: { accessToken: string, createdAt: number, expiresIn: number }): ReturnType<typeof makeIncomingHttpEvent> => {
  const event = makeIncomingHttpEvent({ method: 'GET', url })
  event.cookies.add('token', { tokenType: 'Bearer', scope: '', stage: 'test', ...token })
  return event
}

describe('Public pages', () => {
  it('counts the posts the API returns on the home page, for anyone', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/' }))

    expect(response.statusCode).toBe(200)
    expect(response.html()).toContain('Your timeline is live')
    expect(response.html()).toContain('2 posts published.')
    // No token, so the API is asked without one: the home page is public.
    expect(received).toEqual([{ method: 'GET', url: '/posts?limit=10', authorization: '' }])
  })

  it('still renders the home page when the API is down', async () => {
    apiStatus = 500
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/' }))

    expect(response.statusCode).toBe(200)
    expect(response.html()).toContain('0 posts published.')
  })

  it('serves the login page, with its form', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/login' }))
    const html = response.html()

    expect(response.statusCode).toBe(200)
    expect(html).toContain('type="email"')
    expect(html).toContain('type="password"')
    expect(html).toContain('href="/register"')
  })
})

describe('Private pages', () => {
  it('send a visitor without a session to the login page', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/users' }))

    expect(response.statusCode).toBe(302)
    expect(response.getHeader('Location')).toBe('/login')
    expect(received).toEqual([])
  })

  it('send a visitor whose token has expired to the login page', async () => {
    const app = await createTestApp()
    const anHourAndMore = 2 * 3600 * 1000

    const response = await app.send(getAs('/users', { accessToken: 'old-token', createdAt: Date.now() - anHourAndMore, expiresIn: 3600 }))

    expect(response.statusCode).toBe(302)
    expect(response.getHeader('Location')).toBe('/login')
    expect(received).toEqual([])
  })

  it('list the users the API returns, on behalf of a signed-in user', async () => {
    const app = await createTestApp()

    const response = await app.send(getAs('/users', { accessToken: 'test-token', createdAt: Date.now(), expiresIn: 3600 }))
    const html = response.html()

    expect(response.statusCode).toBe(200)
    expect(html).toContain('Grace Hopper')
    expect(html).toContain('grace@example.com')
    // The current user is resolved first (it fills the header), then the page's own data.
    expect(received).toEqual([
      { method: 'GET', url: '/users/me', authorization: 'Bearer test-token' },
      { method: 'GET', url: '/users?limit=10', authorization: 'Bearer test-token' }
    ])
  })

  it('show the post that the path names, fetched by id on behalf of the visitor', async () => {
    const app = await createTestApp()

    const response = await app.send(getAs('/posts/8', { accessToken: 'test-token', createdAt: Date.now(), expiresIn: 3600 }))
    const html = response.html()

    expect(response.statusCode).toBe(200)
    expect(html).toContain('Second.')
    expect(html).toContain('Grace Hopper')
    expect(html).not.toContain('First.')
    expect(received).toContainEqual({ method: 'GET', url: '/posts/8', authorization: 'Bearer test-token' })
  })

  it('show the edit form of the post that the path names', async () => {
    const app = await createTestApp()

    const response = await app.send(getAs('/posts/8/edit', { accessToken: 'test-token', createdAt: Date.now(), expiresIn: 3600 }))
    const html = response.html()

    expect(response.statusCode).toBe(200)
    expect(html).toContain('>Second.</textarea>')
    expect(html).not.toContain('First.')
  })

  it('show the user that the path names', async () => {
    const app = await createTestApp()

    const response = await app.send(getAs('/users/2', { accessToken: 'test-token', createdAt: Date.now(), expiresIn: 3600 }))
    const html = response.html()

    expect(response.statusCode).toBe(200)
    expect(html).toContain('Grace Hopper')
    expect(received).toContainEqual({ method: 'GET', url: '/users/2', authorization: 'Bearer test-token' })
  })

  it('show the edit form of the user that the path names', async () => {
    const app = await createTestApp()

    const response = await app.send(getAs('/users/2/edit', { accessToken: 'test-token', createdAt: Date.now(), expiresIn: 3600 }))
    const html = response.html()

    expect(response.statusCode).toBe(200)
    expect(html).toContain('value="Grace Hopper"')
    expect(html).toContain('value="grace@example.com"')
  })

  it('say that a post does not exist when the API does not know it', async () => {
    const app = await createTestApp()

    const response = await app.send(getAs('/posts/99', { accessToken: 'test-token', createdAt: Date.now(), expiresIn: 3600 }))

    expect(response.statusCode).toBe(404)
    expect(response.html()).toContain('Page not found: /posts/99')
  })
})

describe('When the API refuses or fails', () => {
  const token = { accessToken: 'test-token', createdAt: Date.now(), expiresIn: 3600 }

  it('answers 401 and the unauthorized page when the API does not accept the token', async () => {
    apiStatus = 401
    const app = await createTestApp()

    const response = await app.send(getAs('/posts/8', token))

    expect(response.statusCode).toBe(401)
    expect(response.html()).toContain('I think you&#x27;re an alien! Eh ?')
  })

  it('answers 403 and the forbidden page when the API forbids what was asked', async () => {
    apiStatus = 403
    const app = await createTestApp()

    const response = await app.send(getAs('/posts/8', token))

    expect(response.statusCode).toBe(403)
    expect(response.html()).toContain('I think you&#x27;re not supposed to be here! Eh ?')
  })

  it('answers 500 and the default error page when the API fails', async () => {
    apiStatus = 500
    const app = await createTestApp()

    const response = await app.send(getAs('/posts/8', token))

    expect(response.statusCode).toBe(500)
    expect(response.html()).toContain('Oops! Something went wrong!')
  })
})

describe('Changing the password', () => {
  /**
   * No page of this starter submits `ChangePasswordForm`, so the test brings a page of its own that
   * asks the application's real `securityService` to change the password, inside a real event: the
   * real container, the real client, the visitor's token and a real HTTP call to the API.
   */
  const probe = definePage(
    ({ securityService }: { securityService: ISecurityService }) => ({
      async handle (): Promise<{ changed: boolean }> {
        await securityService.changePassword({ password: 'old-passphrase', newPassword: 'new-passphrase', confirmPassword: 'new-passphrase' })
        return { changed: true }
      },
      render: () => createElement('p', null, 'password changed')
    }),
    { path: '/probe/change-password' }
  )

  it('calls the route the API has, POST /change-password, with the visitor token and the passwords', async () => {
    const app = await createTestApp({ modules: [...await discoverAppModules(), probe] })

    const response = await app.send(getAs('/probe/change-password', { accessToken: 'test-token', createdAt: Date.now(), expiresIn: 3600 }))

    expect(response.statusCode).toBe(200)
    expect(response.html()).toContain('password changed')
    expect(received).toContainEqual({ method: 'POST', url: '/change-password', authorization: 'Bearer test-token' })
    expect(JSON.parse(lastBody)).toEqual({ password: 'old-passphrase', newPassword: 'new-passphrase', confirmPassword: 'new-passphrase' })
  })
})

describe('What a page reads from its address', () => {
  // Each page asks the API for a list, and the size of that list is the `limit` of the address: a number
  // from 1 to 100, and 10 when the address does not say. Whatever else is in the address never reaches the API.
  const pages: Array<[string, string, boolean]> = [
    ['/', '/posts', false],
    ['/users', '/users', true],
    ['/users/1', '/posts', true]
  ]

  const limitAsked = async (address: string, listPath: string, signedIn: boolean, body?: Record<string, unknown>): Promise<string | undefined> => {
    received.length = 0
    const app = await createTestApp()
    const event = makeIncomingHttpEvent({ method: 'GET', url: address, body })
    if (signedIn) event.cookies.add('token', { tokenType: 'Bearer', scope: '', stage: 'test', accessToken: 'test-token', createdAt: Date.now(), expiresIn: 3600 })

    await app.send(event)

    return received.find((call) => call.url?.startsWith(`${listPath}?`))?.url?.slice(listPath.length + 1)
  }

  describe.each(pages)('%s', (path, listPath, signedIn) => {
    it('asks the API for as many items as the query string says', async () => {
      expect(await limitAsked(`${path}?limit=2`, listPath, signedIn)).toBe('limit=2')
      expect(await limitAsked(`${path}?limit=50`, listPath, signedIn)).toBe('limit=50')
    })

    it('asks for ten when the address does not say', async () => {
      expect(await limitAsked(path, listPath, signedIn)).toBe('limit=10')
    })

    it.each(['abc', '-5', '1e9', '', '2.5', '2abc'])('asks for ten when the limit is %j, which is not a whole number', async (limit) => {
      expect(await limitAsked(`${path}?limit=${limit}`, listPath, signedIn)).toBe('limit=10')
    })

    it('asks for a hundred at the most, and one at the least', async () => {
      expect(await limitAsked(`${path}?limit=1000000`, listPath, signedIn)).toBe('limit=100')
      expect(await limitAsked(`${path}?limit=0`, listPath, signedIn)).toBe('limit=1')
    })

    it('never lets the limit carry another parameter to the API', async () => {
      expect(await limitAsked(`${path}?limit=2%26role=admin`, listPath, signedIn)).toBe('limit=10')
    })

    it('does not take the limit from a body', async () => {
      expect(await limitAsked(path, listPath, signedIn, { limit: 1 })).toBe('limit=10')
    })
  })
})
