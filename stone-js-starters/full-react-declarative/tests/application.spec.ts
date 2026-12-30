import { AddressInfo } from 'node:net'
import { createServer, Server } from 'node:http'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

/**
 * The whole application, booted in memory and asked real questions.
 *
 * Nothing is mocked and nothing is listed: `createTestApp()` discovers `app/**`, and each event goes
 * through the same kernel production runs. If this passes the application works; if it fails the
 * application is broken.
 *
 * This starter is a blog dashboard: a React client of a blog API that it does not ship. Its home,
 * login and register pages are public, every other page is behind `AuthMiddleware`, and the pages
 * read their data from the API with the visitor's bearer token. So the suite asks what a visitor
 * would ask (who gets in, who is sent to the login page, what a signed-in user sees), and the API is
 * a small real HTTP server started on a free port and handed to the application through
 * `API_BASE_URL`. The framework itself is never replaced.
 */

const users = [{ id: 1, name: 'Ada Lovelace', email: 'ada@example.com', avatar: '', createdAt: 1700000000000 }]

const posts = [
  {
    id: 7,
    title: 'Hello from the API',
    content: 'Posts are loaded from the blog API.',
    authorId: 1,
    author: users[0],
    createdAt: 1700000000000,
    updatedAt: 1700000000000
  }
]

/** What the API was asked since the last test: method, url and the `Authorization` header. */
const received: Array<{ method?: string, url?: string, authorization?: string }> = []

let api: Server

beforeAll(async () => {
  api = createServer((request, response) => {
    received.push({ method: request.method, url: request.url, authorization: request.headers.authorization })
    response.setHeader('Content-Type', 'application/json')

    const url = request.url ?? ''
    const post = posts.find((candidate) => url === `/posts/${candidate.id}`)

    if (url.startsWith('/users/me')) return response.end(JSON.stringify(users[0]))
    if (url === `/users/${users[0].id}`) return response.end(JSON.stringify(users[0]))
    if (post !== undefined) return response.end(JSON.stringify(post))
    if (url.startsWith('/posts?')) return response.end(JSON.stringify(posts))

    response.statusCode = 404
    response.end('{}')
  })

  await new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve))
  // Read by `AppConfiguration` while the application boots, so it must be set before `createTestApp()`.
  process.env.API_BASE_URL = `http://127.0.0.1:${String((api.address() as AddressInfo).port)}`
})

afterAll(async () => {
  delete process.env.API_BASE_URL
  api.closeAllConnections()
  await new Promise<void>((resolve) => api.close(() => resolve()))
})

beforeEach(() => {
  received.length = 0
})

/** A GET request carrying the `token` cookie the login flow stores, valid for `expiresIn` seconds. */
const getAs = (url: string, token: { accessToken: string, createdAt: number, expiresIn: number }): ReturnType<typeof makeIncomingHttpEvent> => {
  const event = makeIncomingHttpEvent({ method: 'GET', url })
  event.cookies.add('token', { tokenType: 'Bearer', scope: '', stage: 'test', ...token })
  return event
}

describe('Public pages', () => {
  it('welcomes anyone on the home page, without calling the API', async () => {
    const app = await createTestApp()

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/' }))
    const html = response.html()

    expect(response.statusCode).toBe(200)
    expect(html).toContain('<title>Welcome to Stone.js</title>')
    expect(html).toContain('Your Blog Dashboard is running.')
    expect(html).toContain('href="/posts"')
    expect(html).toContain('href="/users"')
    expect(received).toEqual([])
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

    const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: '/posts' }))

    expect(response.statusCode).toBe(302)
    expect(response.getHeader('Location')).toBe('/login')
    expect(received).toEqual([])
  })

  it('send a visitor whose token has expired to the login page', async () => {
    const app = await createTestApp()
    const anHourAndMore = 2 * 3600 * 1000

    const response = await app.send(getAs('/posts', { accessToken: 'old-token', createdAt: Date.now() - anHourAndMore, expiresIn: 3600 }))

    expect(response.statusCode).toBe(302)
    expect(response.getHeader('Location')).toBe('/login')
    expect(received).toEqual([])
  })

  it('list the posts the API returns, on behalf of a signed-in user', async () => {
    const app = await createTestApp()

    const response = await app.send(getAs('/posts', { accessToken: 'test-token', createdAt: Date.now(), expiresIn: 3600 }))
    const html = response.html()

    expect(response.statusCode).toBe(200)
    expect(html).toContain('Hello from the API')
    expect(html).toContain('Ada Lovelace')
    expect(html).toContain('href="/posts/create"')
    // The current user is resolved first, then the posts, both on behalf of the visitor.
    expect(received).toEqual([
      { method: 'GET', url: '/users/me', authorization: 'Bearer test-token' },
      { method: 'GET', url: '/posts?limit=10', authorization: 'Bearer test-token' }
    ])
  })

  it('show the post that the path names, fetched by id on behalf of the visitor', async () => {
    const app = await createTestApp()

    const response = await app.send(getAs('/posts/7', { accessToken: 'test-token', createdAt: Date.now(), expiresIn: 3600 }))
    const html = response.html()

    expect(response.statusCode).toBe(200)
    expect(html).toContain('Hello from the API')
    expect(html).toContain('Posts are loaded from the blog API.')
    expect(received).toContainEqual({ method: 'GET', url: '/posts/7', authorization: 'Bearer test-token' })
  })

  it('show the edit form of the post that the path names', async () => {
    const app = await createTestApp()

    const response = await app.send(getAs('/posts/7/edit', { accessToken: 'test-token', createdAt: Date.now(), expiresIn: 3600 }))
    const html = response.html()

    expect(response.statusCode).toBe(200)
    expect(html).toContain('<h1>Hello from the API</h1>')
    expect(html).toContain('value="Hello from the API"')
  })

  it('show the user that the path names', async () => {
    const app = await createTestApp()

    const response = await app.send(getAs('/users/1', { accessToken: 'test-token', createdAt: Date.now(), expiresIn: 3600 }))
    const html = response.html()

    expect(response.statusCode).toBe(200)
    expect(html).toContain('Ada Lovelace')
    expect(html).toContain('ada@example.com')
    expect(received).toContainEqual({ method: 'GET', url: '/users/1', authorization: 'Bearer test-token' })
  })

  it('show the edit form of the user that the path names', async () => {
    const app = await createTestApp()

    const response = await app.send(getAs('/users/1/edit', { accessToken: 'test-token', createdAt: Date.now(), expiresIn: 3600 }))
    const html = response.html()

    expect(response.statusCode).toBe(200)
    expect(html).toContain('value="ada@example.com"')
  })

  it('say that a post does not exist when the API does not know it', async () => {
    const app = await createTestApp()

    const response = await app.send(getAs('/posts/99', { accessToken: 'test-token', createdAt: Date.now(), expiresIn: 3600 }))

    expect(response.statusCode).toBe(404)
  })
})
