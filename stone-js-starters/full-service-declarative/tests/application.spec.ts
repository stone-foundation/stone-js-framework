import { inspect } from 'node:util'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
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
 *
 * Besides the routes, the suite holds the promises a user account makes: a password is never shown
 * and never stored as it was typed, a logged-out token stops working, and nobody changes what
 * somebody else owns. The twin starter runs the same suite.
 */
describe('Application', () => {
  const userAgent = 'starter-test'
  const credentials = { name: 'Ada', email: 'ada@example.test', password: 'a-long-passphrase' }
  const hash = /^\$2[aby]\$\d+\$/

  let app: TestClient
  let directory: string
  let databaseUrl: string
  let accessToken: string
  let graceToken: string
  let adaId: number
  let graceId: number

  const send = async (method: string, url: string, options: { body?: Record<string, unknown>, headers?: Record<string, string> } = {}): Promise<any> => {
    return await app.send(makeIncomingHttpEvent({
      method,
      url,
      body: options.body,
      headers: { 'user-agent': userAgent, ...options.headers }
    }))
  }

  const as = async (token: string, method: string, url: string, body?: Record<string, unknown>): Promise<any> => {
    return await send(method, url, { body, headers: { Authorization: `Bearer ${token}` } })
  }

  const asAda = async (method: string, url: string, body?: Record<string, unknown>): Promise<any> => await as(accessToken, method, url, body)

  const asGrace = async (method: string, url: string, body?: Record<string, unknown>): Promise<any> => await as(graceToken, method, url, body)

  /** Registers an account and signs it in, the way a visitor does. */
  const signUp = async (name: string, email: string, password: string): Promise<string> => {
    expect((await send('POST', '/register', { body: { name, email, password } })).statusCode).toBe(204)
    return (await send('POST', '/login', { body: { email, password } })).json().accessToken
  }

  /**
   * Signs an existing account in from a device, which is a user agent of its own: one device, one
   * session. Returns a function that sends requests as that device, with the token it was given.
   */
  const signInFrom = async (email: string, password: string, device: string): Promise<(method: string, url: string, body?: Record<string, unknown>) => Promise<any>> => {
    const login = await send('POST', '/login', { body: { email, password }, headers: { 'user-agent': device } })
    expect(login.statusCode).toBe(200)
    const token: string = login.json().accessToken
    return async (method, url, body) => await send(method, url, { body, headers: { Authorization: `Bearer ${token}`, 'user-agent': device } })
  }

  /** Runs `action` while everything written to the console is collected, and returns what was written. */
  const captureConsole = async (action: () => Promise<void>): Promise<string> => {
    const written: string[] = []
    const spies = (['log', 'info', 'warn', 'error', 'debug', 'table'] as const).map((method) => {
      return vi.spyOn(console, method).mockImplementation((...args: unknown[]) => { written.push(inspect(args, { depth: 8 })) })
    })

    try {
      await action()
    } finally {
      spies.forEach((spy) => spy.mockRestore())
    }

    return written.join('\n')
  }

  /** Reads the database file itself, to see what was stored and not only what was answered. */
  const stored = async (sql: string, args: Array<string | number> = []): Promise<Array<Record<string, unknown>>> => {
    const client = createClient({ url: databaseUrl })
    try {
      return (await client.execute({ sql, args })).rows as unknown as Array<Record<string, unknown>>
    } finally {
      client.close()
    }
  }

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), 'full-service-'))
    databaseUrl = `file:${join(directory, 'test.db')}`

    const client = createClient({ url: databaseUrl })
    const { apply } = await pushSQLiteSchema(schema, drizzle(client))
    await apply()
    client.close()

    process.env.DATABASE_URL = databaseUrl
    app = await createTestApp()

    accessToken = await signUp(credentials.name, credentials.email, credentials.password)
    graceToken = await signUp('Grace', 'grace@example.test', 'another-passphrase')
    adaId = (await asAda('GET', '/users/me')).json().id
    graceId = (await asGrace('GET', '/users/me')).json().id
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
      const all = await asAda('GET', '/posts?limit=5')
      const byAuthor = await asAda('GET', `/posts/authors/${adaId}`)
      const byStranger = await asAda('GET', `/posts/authors/${adaId + 100}`)

      expect(all.json()).toEqual([expect.objectContaining({ id: postId })])
      expect(byAuthor.json()).toEqual([expect.objectContaining({ id: postId })])
      expect(byStranger.json()).toEqual([])
    })

    it('updates the post that the path names, and no other', async () => {
      const other: number = (await asAda('POST', '/posts', { title: 'Other', content: 'Untouched' })).json().id

      const updated = await asAda('PATCH', `/posts/${postId}`, { title: 'Renamed' })

      expect(updated.statusCode).toBe(204)
      expect((await asAda('GET', `/posts/${postId}`)).json()).toMatchObject({ title: 'Renamed' })
      expect((await asAda('GET', `/posts/${other}`)).json()).toMatchObject({ title: 'Other' })
    })

    it('comments on the post that the path names and lists, shows and deletes the comment', async () => {
      const created = await asAda('POST', `/comments/posts/${postId}`, { content: 'Nice' })
      const commentId: number = created.json().id

      expect((await asAda('GET', `/comments/${commentId}`)).json()).toMatchObject({ content: 'Nice', postId, author: { id: adaId } })
      expect((await asAda('GET', `/comments/posts/${postId}`)).json()).toEqual([expect.objectContaining({ id: commentId })])
      expect((await asAda('GET', `/comments/authors/${adaId}`)).json()).toEqual([expect.objectContaining({ id: commentId })])
      expect((await asAda('GET', '/comments')).json()).toEqual([expect.objectContaining({ id: commentId })])

      expect((await asAda('DELETE', `/comments/${commentId}`)).statusCode).toBe(204)
      expect((await asAda('GET', `/comments/posts/${postId}`)).json()).toEqual([])
    })

    it('shows the user that the path names, and lets that user update their own profile', async () => {
      expect((await asAda('GET', `/users/${graceId}`)).json()).toMatchObject({ name: 'Grace' })

      expect((await asGrace('PATCH', `/users/${graceId}`, { name: 'Grace H' })).statusCode).toBe(204)

      expect((await asAda('GET', `/users/${graceId}`)).json()).toMatchObject({ name: 'Grace H' })
      expect((await asAda('GET', '/users/me')).json()).toMatchObject({ name: 'Ada' })
      expect((await asAda('GET', `/users/${graceId}/avatar`)).statusCode).toBeGreaterThanOrEqual(400)
    })

    it('deletes the post that the path names', async () => {
      expect((await asAda('DELETE', `/posts/${postId}`)).statusCode).toBe(204)
      expect((await asAda('GET', `/posts/${postId}`)).statusCode).toBe(404)
    })
  })

  describe('what a caller is shown', () => {
    it('never carries a password hash, in a list, by id, for the current user or inside a post', async () => {
      const post: number = (await asAda('POST', '/posts', { title: 'Shown', content: 'Public' })).json().id
      await asAda('POST', `/comments/posts/${post}`, { content: 'Public too' })

      // The hash exists in the database, so its absence below proves something.
      expect(String((await stored('select password from users where id = ?', [adaId]))[0].password)).toMatch(hash)

      const answers = [
        await asAda('GET', '/users'),
        await asAda('GET', `/users/${adaId}`),
        await asAda('GET', `/users/${graceId}`),
        await asAda('GET', '/users/me'),
        await asAda('GET', '/posts'),
        await asAda('GET', `/posts/${post}`),
        await asAda('GET', '/comments')
      ]

      for (const answer of answers) {
        expect(answer.statusCode).toBe(200)
        expect(JSON.stringify(answer.json())).not.toMatch(/password|\$2[aby]\$/)
      }
    })

    it('never carries a password hash after an update either', async () => {
      const response = await asAda('PATCH', `/users/${adaId}`, { name: 'Ada' })

      expect(response.statusCode).toBe(204)
      expect(JSON.stringify(response.content ?? '')).not.toMatch(/password|\$2[aby]\$/)
    })
  })

  describe('the password', () => {
    const linus = { name: 'Linus', email: 'linus@example.test', password: 'first-passphrase' }
    const changed = 'second-passphrase'

    it('is stored hashed, replaces the old one, and the new one signs in', async () => {
      const token = await signUp(linus.name, linus.email, linus.password)
      const before = String((await stored('select password from users where email = ?', [linus.email]))[0].password)

      expect((await as(token, 'POST', '/change-password', { password: 'not-my-password', newPassword: changed })).statusCode).toBe(401)
      expect((await send('POST', '/login', { body: { email: linus.email, password: linus.password } })).statusCode).toBe(200)

      const response = await as(token, 'POST', '/change-password', { password: linus.password, newPassword: changed })
      const after = String((await stored('select password from users where email = ?', [linus.email]))[0].password)

      expect(response.statusCode).toBe(204)
      expect(after).toMatch(hash)
      expect(after).not.toBe(changed)
      expect(after).not.toBe(before)
      expect((await send('POST', '/login', { body: { email: linus.email, password: linus.password } })).statusCode).toBe(401)

      const login = await send('POST', '/login', { body: { email: linus.email, password: changed } })

      expect(login.statusCode).toBe(200)
      expect((await as(login.json().accessToken, 'GET', '/users/me')).json()).toMatchObject({ email: linus.email })
    })

    it('is refused a change that names no current password or no new one', async () => {
      const token = await signUp('Barbara', 'barbara@example.test', 'barbara-passphrase')

      expect((await as(token, 'POST', '/change-password', { newPassword: changed })).statusCode).toBe(401)
      expect((await as(token, 'POST', '/change-password', { password: 'barbara-passphrase' })).statusCode).toBe(400)
      expect((await send('POST', '/login', { body: { email: 'barbara@example.test', password: 'barbara-passphrase' } })).statusCode).toBe(200)
    })

    it('closes the other sessions of the user when it changes, and keeps the one that changed it', async () => {
      const email = 'hedy@example.test'
      await signUp('Hedy', email, 'hedy-passphrase')
      const phone = await signInFrom(email, 'hedy-passphrase', 'phone')
      const laptop = await signInFrom(email, 'hedy-passphrase', 'laptop')
      expect((await phone('GET', '/users/me')).statusCode).toBe(200)
      expect((await laptop('GET', '/users/me')).statusCode).toBe(200)

      // A change that is refused closes nothing.
      expect((await laptop('POST', '/change-password', { password: 'not-my-password', newPassword: 'hedy-new-passphrase' })).statusCode).toBe(401)
      expect((await phone('GET', '/users/me')).statusCode).toBe(200)

      expect((await laptop('POST', '/change-password', { password: 'hedy-passphrase', newPassword: 'hedy-new-passphrase' })).statusCode).toBe(204)

      // The caller stays signed in, the other device is signed out.
      expect((await laptop('GET', '/users/me')).statusCode).toBe(200)
      expect((await phone('GET', '/users/me')).statusCode).toBe(401)
      const open = await stored('select user_agent from sessions join users on users.id = sessions.user_id where email = ? and closed_at is null', [email])
      expect(open).toEqual([{ user_agent: 'laptop' }])
      expect((await send('POST', '/login', { body: { email, password: 'hedy-new-passphrase' } })).statusCode).toBe(200)
    })

    it('is never taken as typed from a user that a route creates or updates', async () => {
      const created = await asAda('POST', '/users', { name: 'Edsger', email: 'edsger@example.test', password: 'plain-text-secret' })
      const [edsger] = await stored('select password from users where email = ?', ['edsger@example.test'])

      expect(created.statusCode).toBe(200)
      expect(edsger.password === null || hash.test(String(edsger.password))).toBe(true)
      expect((await asAda('POST', '/users', { name: 'No email' })).statusCode).toBe(400)

      await asAda('PATCH', '/users/me', { password: 'hijacked-passphrase' })

      expect((await send('POST', '/login', { body: { email: credentials.email, password: 'hijacked-passphrase' } })).statusCode).toBe(401)
      expect((await send('POST', '/login', { body: { email: credentials.email, password: credentials.password } })).statusCode).toBe(200)
    })
  })

  describe('who may change what', () => {
    let postId: number
    let commentId: number

    beforeAll(async () => {
      postId = (await asAda('POST', '/posts', { title: 'Mine', content: 'Original' })).json().id
      commentId = (await asAda('POST', `/comments/posts/${postId}`, { content: 'Mine too' })).json().id
    })

    it('refuses to update a post to somebody who is not its author, and leaves it as it was', async () => {
      const response = await asGrace('PATCH', `/posts/${postId}`, { title: 'Hijacked', content: 'Hijacked', authorId: graceId })

      expect(response.statusCode).toBe(403)
      expect((await asAda('GET', `/posts/${postId}`)).json()).toMatchObject({ title: 'Mine', content: 'Original', author: { id: adaId } })
    })

    it('refuses to delete a post to somebody who is not its author', async () => {
      expect((await asGrace('DELETE', `/posts/${postId}`)).statusCode).toBe(403)
      expect((await asAda('GET', `/posts/${postId}`)).statusCode).toBe(200)
    })

    it('lets the author change the title and the content, and nothing else', async () => {
      const before = (await asAda('GET', `/posts/${postId}`)).json()

      const response = await asAda('PATCH', `/posts/${postId}`, { title: 'Edited', content: 'Edited body', authorId: graceId, id: 9999, createdAt: 1 })
      const after = (await asAda('GET', `/posts/${postId}`)).json()

      expect(response.statusCode).toBe(204)
      expect(after).toMatchObject({ id: postId, title: 'Edited', content: 'Edited body', createdAt: before.createdAt, author: { id: adaId } })
      expect((await asAda('GET', '/posts/9999')).statusCode).toBe(404)
    })

    it('answers 404, not 500, for a post that does not exist', async () => {
      expect((await asAda('PATCH', '/posts/99999', { title: 'Ghost' })).statusCode).toBe(404)
      expect((await asAda('DELETE', '/posts/99999')).statusCode).toBe(404)
    })

    it('refuses to delete a comment to somebody who is not its author, and 404s on an unknown one', async () => {
      expect((await asGrace('DELETE', `/comments/${commentId}`)).statusCode).toBe(403)
      expect((await asAda('GET', `/comments/${commentId}`)).statusCode).toBe(200)
      expect((await asAda('DELETE', '/comments/99999')).statusCode).toBe(404)
      expect((await asAda('DELETE', `/comments/${commentId}`)).statusCode).toBe(204)
    })

    it('refuses to update or delete a user to somebody who is not that user', async () => {
      expect((await asAda('PATCH', `/users/${graceId}`, { name: 'Hijacked' })).statusCode).toBe(403)
      expect((await asAda('DELETE', `/users/${graceId}`)).statusCode).toBe(403)
      expect((await asAda('GET', `/users/${graceId}`)).json()).toMatchObject({ name: 'Grace H' })
    })

    it('lets a user update themself, by id or as the current user, but not their id or their creation date', async () => {
      const before = (await asAda('GET', '/users/me')).json()

      expect((await asAda('PATCH', '/users/me', { name: 'Ada L', id: graceId, createdAt: 1 })).statusCode).toBe(204)
      expect((await asAda('PATCH', `/users/${adaId}`, { name: 'Ada' })).statusCode).toBe(204)

      expect((await asAda('GET', '/users/me')).json()).toMatchObject({ id: adaId, name: 'Ada', createdAt: before.createdAt })
    })

    it('takes the avatar from an uploaded file only, never from a name in the body', async () => {
      expect((await asAda('PATCH', '/users/me', { avatar: '../../etc/passwd' })).statusCode).toBe(204)

      expect((await asAda('GET', '/users/me')).json()).toMatchObject({ avatar: null })
      expect((await stored('select avatar from users where id = ?', [adaId]))[0].avatar).toBeNull()
    })

    it('lets a user delete themself, and then the account is gone', async () => {
      expect((await asGrace('DELETE', `/users/${graceId}`)).statusCode).toBe(204)

      expect((await asAda('GET', `/users/${graceId}`)).statusCode).toBe(404)
      expect((await asGrace('GET', '/users/me')).statusCode).toBe(401)
    })
  })

  describe('what a request may set', () => {
    const count = async (table: 'users' | 'posts' | 'comments'): Promise<number> => Number((await stored(`select count(*) as n from ${table}`))[0].n)

    it('registers an account from a name, an email and a password, and nothing else', async () => {
      const response = await send('POST', '/register', {
        body: { name: 'Mallory', email: 'mallory@example.test', password: 'mallory-passphrase', id: 4242, avatar: '../../package.json', createdAt: 1, updatedAt: 1 }
      })
      const [row] = await stored('select id, avatar, created_at, updated_at from users where email = ?', ['mallory@example.test'])

      expect(response.statusCode).toBe(204)
      expect(row.id).not.toBe(4242)
      expect(row.avatar).toBeNull()
      expect(Number(row.created_at)).toBeGreaterThan(1)
      expect(Number(row.updated_at)).toBeGreaterThan(1)
      expect((await send('POST', '/login', { body: { email: 'mallory@example.test', password: 'mallory-passphrase' } })).statusCode).toBe(200)
    })

    it.each([
      ['without a name', { email: 'nobody@example.test', password: 'a-passphrase' }],
      ['without an email', { name: 'Nobody', password: 'a-passphrase' }],
      ['without a password', { name: 'Nobody', email: 'nobody@example.test' }],
      ['with empty fields', { name: '', email: '', password: '' }],
      ['with a number as the password', { name: 'Nobody', email: 'nobody@example.test', password: 12345678 }],
      ['with a list as the name', { name: ['Nobody'], email: 'nobody@example.test', password: 'a-passphrase' }],
      ['with an object as the email', { name: 'Nobody', email: { $ne: '' }, password: 'a-passphrase' }]
    ])('refuses to register an account %s with a 400, and stores nothing', async (_case, body) => {
      const before = await count('users')

      const response = await send('POST', '/register', { body })

      expect(response.statusCode).toBe(400)
      expect(await count('users')).toBe(before)
    })

    it('refuses to register an account from a request with no body', async () => {
      const before = await count('users')

      expect((await send('POST', '/register')).statusCode).toBe(400)
      expect(await count('users')).toBe(before)
    })

    it('gives a new post and a new comment the id the server chooses, and the author the request is signed by', async () => {
      const post = await asAda('POST', '/posts', { title: 'Claimed', content: 'Body', id: 7777, authorId: 99999 })
      const postId: number = post.json().id
      const comment = await asAda('POST', `/comments/posts/${postId}`, { content: 'Claimed too', id: 8888, authorId: 99999, postId: 1 })
      const commentId: number = comment.json().id

      expect(postId).not.toBe(7777)
      expect(commentId).not.toBe(8888)
      expect(await stored('select author_id from posts where id = ?', [postId])).toEqual([{ author_id: adaId }])
      expect(await stored('select author_id, post_id from comments where id = ?', [commentId])).toEqual([{ author_id: adaId, post_id: postId }])
      expect(await count('posts')).toBeGreaterThan(0)
      expect(await stored('select id from posts where id = 7777')).toEqual([])
    })
  })

  describe('the avatar route', () => {
    const file = `${randomUUID()}-avatar.txt`
    const uploads = join(process.cwd(), 'public', 'uploads')
    let created: string | undefined

    /** Stores a value as the avatar of Ada, the way a database written by older code could hold it. */
    const storeAvatar = async (avatar: string | null): Promise<void> => {
      await stored('update users set avatar = ? where id = ?', [avatar as any, adaId])
    }

    beforeAll(async () => {
      // The route serves `public/uploads/<avatar>` relative to the working directory. Make the directory
      // exist, as it does in any application that has had an upload: a path that goes up from a
      // directory that is not there fails by itself and proves nothing.
      created = await mkdir(uploads, { recursive: true })
      await writeFile(join(uploads, file), 'an avatar')
    })

    afterAll(async () => {
      await rm(join(uploads, file), { force: true })
      if (created !== undefined) await rm(created, { recursive: true, force: true })
      await storeAvatar(null)
    })

    it('serves an avatar that is a file name inside public/uploads', async () => {
      await storeAvatar(file)

      const response = await asAda('GET', `/users/${adaId}/avatar`)

      expect(response.statusCode).toBe(200)
      expect(response.getHeader('content-disposition')).toContain(file)
      expect(Number(response.getHeader('content-length'))).toBe('an avatar'.length)
    })

    it.each([
      ['goes up out of the directory', '../../package.json'],
      ['goes up and down again', 'nested/../../../package.json'],
      ['goes up with backslashes', '..\\..\\package.json'],
      ['is a directory', '..'],
      ['is an absolute path', `${process.cwd()}/package.json`]
    ])('does not serve a file outside public/uploads when the stored avatar %s', async (_case, avatar) => {
      await storeAvatar(avatar)

      const response = await asAda('GET', `/users/${adaId}/avatar`)

      expect(response.statusCode).toBe(404)
    })

    it('answers 404 for a user who has no avatar', async () => {
      await storeAvatar(null)

      expect((await asAda('GET', `/users/${adaId}/avatar`)).statusCode).toBe(404)
    })
  })

  describe('what it logs', () => {
    it('never writes the credential, whatever the demo hooks print', async () => {
      const forged = 'forged.credential.value'
      const output = await captureConsole(async () => {
        expect((await asAda('GET', '/users/me')).statusCode).toBe(200)
        expect((await as(forged, 'GET', '/users/me')).statusCode).toBe(401)
      })

      expect(output).toContain('Event handled')
      expect(output).not.toContain(accessToken)
      expect(output).not.toContain(forged)
      expect(output).not.toMatch(/Bearer/i)
    })

    it('runs each demo hook under its own name: every kernel middleware that starts is also reported as processed', async () => {
      const output = await captureConsole(async () => {
        expect((await asAda('GET', '/users/me')).statusCode).toBe(200)
      })
      const times = (line: string): number => output.split(line).length - 1

      expect(times('Processing kernel middleware...')).toBeGreaterThan(0)
      expect(times('Kernel middleware processed...')).toBe(times('Processing kernel middleware...'))
    })
  })

  describe('the session', () => {
    it('is closed by logout: the same token is refused afterwards, and a new sign-in works', async () => {
      const token = await signUp('Margaret', 'margaret@example.test', 'margaret-passphrase')
      expect((await as(token, 'GET', '/users/me')).statusCode).toBe(200)

      expect((await as(token, 'POST', '/logout')).statusCode).toBe(204)

      expect((await as(token, 'GET', '/users/me')).statusCode).toBe(401)
      expect((await as(token, 'POST', '/refresh')).statusCode).toBe(401)
      expect((await as(token, 'POST', '/logout')).statusCode).toBe(401)
      expect((await stored('select closed_at from users join sessions on sessions.user_id = users.id where email = ?', ['margaret@example.test']))[0].closed_at).not.toBeNull()

      const again = await send('POST', '/login', { body: { email: 'margaret@example.test', password: 'margaret-passphrase' } })

      expect(again.statusCode).toBe(200)
      expect((await as(again.json().accessToken, 'GET', '/users/me')).statusCode).toBe(200)
      expect((await as(token, 'GET', '/users/me')).statusCode).toBe(401)
    })

    it('is read from the header again to log out', async () => {
      expect((await asAda('POST', '/logout')).statusCode).toBe(204)
      expect((await asAda('GET', '/users/me')).statusCode).toBe(401)
    })

    describe('lifetime', () => {
      const email = 'katherine@example.test'
      const password = 'katherine-passphrase'

      /** Runs `action` with the clock held by the test: only `Date` is faked, so I/O and hashing still run. */
      const withClock = async (start: Date, action: (travelTo: (milliseconds: number) => void) => Promise<void>): Promise<void> => {
        vi.useFakeTimers({ toFake: ['Date'] })
        vi.setSystemTime(start)

        try {
          await action((milliseconds) => vi.setSystemTime(start.getTime() + milliseconds))
        } finally {
          vi.useRealTimers()
        }
      }

      const sessionsOf = async (address: string): Promise<Array<Record<string, any>>> => {
        return await stored('select sessions.* from sessions join users on users.id = sessions.user_id where email = ? order by sessions.id', [address]) as Array<Record<string, any>>
      }

      it('is as long as its token: from the sign-in, and from each refresh', async () => {
        await withClock(new Date('2031-03-04T10:00:00Z'), async (travelTo) => {
          expect((await send('POST', '/register', { body: { name: 'Katherine', email, password } })).statusCode).toBe(204)
          const login = await send('POST', '/login', { body: { email, password } })
          const { accessToken: token, expiresIn } = login.json()
          const [opened] = await sessionsOf(email)

          // `expiresIn` is the lifetime of the token in seconds, the session says it in milliseconds.
          expect(opened.expires_at - opened.created_at).toBe(expiresIn * 1000)

          travelTo(20 * 60 * 1000)
          expect((await as(token, 'POST', '/refresh')).statusCode).toBe(200)

          const [refreshed] = await sessionsOf(email)
          expect(refreshed.expires_at).toBe(Date.now() + expiresIn * 1000)
        })
      })

      it('is refused when its expiry has passed, even while the token is still signed and not expired', async () => {
        const token = await signUp('Annie', 'annie@example.test', 'annie-passphrase')
        expect((await as(token, 'GET', '/users/me')).statusCode).toBe(200)

        await stored('update sessions set expires_at = ? where user_id = (select id from users where email = ?)', [Date.now() - 1000, 'annie@example.test'])

        expect((await as(token, 'GET', '/users/me')).statusCode).toBe(401)
        expect((await as(token, 'POST', '/refresh')).statusCode).toBe(401)
      })

      it('lets a token work for its whole lifetime and no longer, and a new sign-in then opens a new session', async () => {
        const start = new Date('2031-06-01T08:00:00Z')

        await withClock(start, async (travelTo) => {
          await signUp('Mary', 'mary@example.test', 'mary-passphrase')
          const login = await send('POST', '/login', { body: { email: 'mary@example.test', password: 'mary-passphrase' } })
          const { accessToken: token, expiresIn } = login.json()
          const lifetime = expiresIn * 1000

          travelTo(lifetime - 60 * 1000)
          expect((await as(token, 'GET', '/users/me')).statusCode).toBe(200)

          travelTo(lifetime + 60 * 1000)
          expect((await as(token, 'GET', '/users/me')).statusCode).toBe(401)
          expect(await sessionsOf('mary@example.test')).toHaveLength(1)

          const again = await send('POST', '/login', { body: { email: 'mary@example.test', password: 'mary-passphrase' } })

          expect(again.statusCode).toBe(200)
          expect(await sessionsOf('mary@example.test')).toHaveLength(2)
          expect((await as(again.json().accessToken, 'GET', '/users/me')).statusCode).toBe(200)
          expect((await as(token, 'GET', '/users/me')).statusCode).toBe(401)
        })
      })
    })
  })
})
