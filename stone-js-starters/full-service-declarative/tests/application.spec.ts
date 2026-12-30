import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtemp, rm } from 'node:fs/promises'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { pushSQLiteSchema } from 'drizzle-kit/api'
import { createTestApp, TestClient } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import * as schema from '../app/database/schema'
import { DatabaseClient } from '../app/database/DatabaseClient'

/**
 * The whole application, booted in memory and asked real questions.
 *
 * Nothing is mocked and nothing is listed: `createTestApp()` discovers `app/**`, and every event goes
 * through the same kernel production runs, against a real SQLite file created for the run. If this
 * passes the application works; if it fails the application is broken. That is the only kind of test
 * worth shipping in a starter: the previous one stubbed out the framework's own decorators, which
 * meant it could pass while nothing worked.
 */
describe('Application', () => {
  const userAgent = 'starter-test'
  const credentials = { name: 'Ada', email: 'ada@example.test', password: 'a-long-passphrase' }

  let app: TestClient
  let directory: string
  let accessToken: string

  const send = async (method: string, url: string, options: { body?: Record<string, unknown>, headers?: Record<string, string> } = {}): Promise<any> => {
    return await app.send(makeIncomingHttpEvent({
      method,
      url,
      body: options.body,
      headers: { 'user-agent': userAgent, ...options.headers }
    }))
  }

  // Both twins agree that an update or a logout succeeds with an empty answer, not on whether it is 200 or 204.
  const expectSuccess = (response: { statusCode: number }): void => {
    expect(response.statusCode).toBeGreaterThanOrEqual(200)
    expect(response.statusCode).toBeLessThan(300)
  }

  const asAda = async (method: string, url: string, body?: Record<string, unknown>): Promise<any> => {
    return await send(method, url, { body, headers: { Authorization: `Bearer ${accessToken}` } })
  }

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), 'full-service-'))
    const url = `file:${join(directory, 'test.db')}`

    const client = createClient({ url })
    const { apply } = await pushSQLiteSchema(schema, drizzle(client))
    await apply()
    client.close()

    process.env.DATABASE_URL = url
    app = await createTestApp()

    await send('POST', '/register', { body: credentials })
    const login = await send('POST', '/login', { body: { email: credentials.email, password: credentials.password } })
    accessToken = login.json().accessToken
  })

  afterAll(async () => {
    DatabaseClient.close()
    delete process.env.DATABASE_URL
    await rm(directory, { recursive: true, force: true })
  })

  it('answers on the public welcome route', async () => {
    const response = await send('GET', '/')

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ message: expect.stringContaining('Stone.js') })
  })

  describe('the credential', () => {
    it('is accepted when it arrives in the Authorization header', async () => {
      const response = await send('GET', '/users/me', { headers: { Authorization: `Bearer ${accessToken}` } })

      expect(response.statusCode).toBe(200)
      expect(response.json()).toMatchObject({ email: credentials.email })
    })

    it('is refused when the same value arrives only as a query parameter', async () => {
      const response = await send('GET', `/users/me?Authorization=${encodeURIComponent(`Bearer ${accessToken}`)}`)

      expect(response.statusCode).toBe(401)
    })

    it('is refused when the same value arrives only in the request body', async () => {
      const response = await send('POST', '/refresh', { body: { Authorization: `Bearer ${accessToken}` } })

      expect(response.statusCode).toBe(401)
    })

    it('is refused when there is none', async () => {
      const response = await send('GET', '/users/me')

      expect(response.statusCode).toBe(401)
    })

    it('is refused when it is not a token this application signed', async () => {
      const response = await send('GET', '/users/me', { headers: { Authorization: 'Bearer not-a-token' } })

      expect(response.statusCode).toBe(401)
    })

    it('is read from the header again to refresh it', async () => {
      const response = await asAda('POST', '/refresh')

      expect(response.statusCode).toBe(200)
      expect(response.json()).toMatchObject({ tokenType: 'bearer', accessToken: expect.any(String) })
    })
  })

  describe('the data it serves', () => {
    let postId: number

    it('creates a post for the signed-in user and shows it by id', async () => {
      const created = await asAda('POST', '/posts', { title: 'First', content: 'Hello' })
      postId = created.json().id

      const shown = await asAda('GET', `/posts/${postId}`)

      expect(created.statusCode).toBe(200)
      expect(shown.statusCode).toBe(200)
      expect(shown.json()).toMatchObject({ id: postId, title: 'First', author: { email: credentials.email } })
    })

    it('lists posts, and the posts of one author', async () => {
      const { id: authorId } = (await asAda('GET', '/users/me')).json()

      const all = await asAda('GET', '/posts?limit=5')
      const byAuthor = await asAda('GET', `/posts/authors/${authorId}`)
      const byStranger = await asAda('GET', `/posts/authors/${authorId + 100}`)

      expect(all.json()).toEqual([expect.objectContaining({ id: postId })])
      expect(byAuthor.json()).toEqual([expect.objectContaining({ id: postId })])
      expect(byStranger.json()).toEqual([])
    })

    it('updates the post that the path names, and no other', async () => {
      const other = (await asAda('POST', '/posts', { title: 'Other', content: 'Untouched' })).json().id

      const updated = await asAda('PATCH', `/posts/${postId}`, { title: 'Renamed' })

      expectSuccess(updated)
      expect((await asAda('GET', `/posts/${postId}`)).json()).toMatchObject({ title: 'Renamed' })
      expect((await asAda('GET', `/posts/${other}`)).json()).toMatchObject({ title: 'Other' })
    })

    it('comments on the post that the path names and lists, shows and deletes the comment', async () => {
      const { id: authorId } = (await asAda('GET', '/users/me')).json()

      const created = await asAda('POST', `/comments/posts/${postId}`, { content: 'Nice' })
      const commentId = created.json().id

      expect((await asAda('GET', `/comments/${commentId}`)).json()).toMatchObject({ content: 'Nice', postId, author: { id: authorId } })
      expect((await asAda('GET', `/comments/posts/${postId}`)).json()).toEqual([expect.objectContaining({ id: commentId })])
      expect((await asAda('GET', `/comments/authors/${authorId}`)).json()).toEqual([expect.objectContaining({ id: commentId })])
      expect((await asAda('GET', '/comments')).json()).toEqual([expect.objectContaining({ id: commentId })])

      expect((await asAda('DELETE', `/comments/${commentId}`)).statusCode).toBe(204)
      expect((await asAda('GET', `/comments/posts/${postId}`)).json()).toEqual([])
    })

    it('shows, updates and deletes the user that the path names', async () => {
      await send('POST', '/register', { body: { name: 'Grace', email: 'grace@example.test', password: 'another-passphrase' } })
      const grace = (await asAda('GET', '/users')).json().find((user: { email: string }) => user.email === 'grace@example.test')

      expect((await asAda('GET', `/users/${grace.id}`)).json()).toMatchObject({ name: 'Grace' })
      expectSuccess(await asAda('PATCH', `/users/${grace.id}`, { name: 'Grace H' }))
      expect((await asAda('GET', `/users/${grace.id}`)).json()).toMatchObject({ name: 'Grace H' })
      expect((await asAda('GET', '/users/me')).json()).toMatchObject({ name: 'Ada' })
      expect((await asAda('GET', `/users/${grace.id}/avatar`)).statusCode).toBeGreaterThanOrEqual(400)

      expect((await asAda('DELETE', `/users/${grace.id}`)).statusCode).toBe(204)
      expect((await asAda('GET', `/users/${grace.id}`)).statusCode).toBe(404)
    })

    it('deletes the post that the path names', async () => {
      expect((await asAda('DELETE', `/posts/${postId}`)).statusCode).toBe(204)
      expect((await asAda('GET', `/posts/${postId}`)).statusCode).toBe(404)
    })
  })

  describe('the session', () => {
    it('is read from the header again to log out', async () => {
      expectSuccess(await asAda('POST', '/logout'))
    })
  })
})
