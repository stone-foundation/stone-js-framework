import { FakeS3 } from './support/FakeS3'
import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

/**
 * The whole application, booted in memory, with the real S3 driver and the real AWS presigner.
 *
 * Only the storage is substituted: a fake S3 on a local port that checks the presigned PUT the way
 * S3 does. Nothing from Stone.js is mocked, and no AWS account or credential is involved. The
 * credentials set below are placeholders the fake accepts; the app reads them from the AWS default
 * chain like it does in production.
 */
const UPLOAD_KEY = /^uploads\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const s3 = new FakeS3({ bucket: 'uploads', accessKeyId: 'test-access-key', secretAccessKey: 'test-secret-key' })
const env = { ...process.env }

beforeAll(async () => {
  Object.assign(process.env, {
    AWS_REGION: 'eu-west-3',
    UPLOADS_BUCKET: 'uploads',
    UPLOADS_ENDPOINT: await s3.listen(),
    AWS_ACCESS_KEY_ID: 'test-access-key',
    AWS_SECRET_ACCESS_KEY: 'test-secret-key'
  })
  for (const name of ['AWS_SESSION_TOKEN', 'AWS_PROFILE', 'AWS_REQUEST_CHECKSUM_CALCULATION']) Reflect.deleteProperty(process.env, name)
})

afterAll(async () => {
  await s3.close()
  for (const name of Object.keys(process.env)) if (!(name in env)) Reflect.deleteProperty(process.env, name)
  Object.assign(process.env, env)
})

beforeEach(() => {
  s3.objects.clear()
  s3.requests.length = 0
  s3.denyHead = false
})

type App = Awaited<ReturnType<typeof createTestApp>>

/** The answer of `/sign`: where and how to send the bytes, and the key to report afterwards. */
interface Target { key: string, url: string, method: string, headers: Record<string, string>, expiresIn: number }

const post = async (app: App, url: string, body: unknown): Promise<any> =>
  await app.send(makeIncomingHttpEvent({ method: 'POST', url, headers: { 'content-type': 'application/json' }, body: body as Record<string, unknown> }))

const sign = async (app: App, body: unknown): Promise<Target> => (await post(app, '/uploads/sign', body)).json()

/** What the browser does with the answer of /sign: send the bytes straight to the signed URL. */
const upload = async (target: Target, body: string, headers = target.headers): Promise<Response> =>
  await fetch(target.url, { method: target.method, headers, body })

describe('POST /uploads/sign', () => {
  it('signs a PUT for a new key the server chose', async () => {
    const app = await createTestApp()

    const response = await post(app, '/uploads/sign', { contentType: 'video/mp4', size: 11 })

    expect(response.statusCode).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/json')
    const target: Target = response.json()
    expect(target.key).toMatch(UPLOAD_KEY)
    expect(target).toMatchObject({ method: 'PUT', headers: { 'content-type': 'video/mp4' }, expiresIn: 300 })

    const url = new URL(target.url)
    expect(url.origin).toBe(process.env.UPLOADS_ENDPOINT)
    expect(url.pathname).toBe(`/uploads/${target.key}`)
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300')
    // the announced size and type are signed: S3 refuses a body of another length or another type
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toContain('content-length')
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toContain('content-type')
  })

  it('does not carry the checksum of an empty body in the URL', async () => {
    const app = await createTestApp()

    const { url } = await sign(app, { contentType: 'video/mp4', size: 11 })

    expect([...new URL(url).searchParams.keys()].filter((name) => name.startsWith('x-amz-checksum'))).toEqual([])
  })

  it('never lets the client pick the key', async () => {
    const app = await createTestApp()

    const first = await sign(app, { contentType: 'video/mp4', size: 1, key: 'uploads/victim', id: 'victim' })
    const second = await sign(app, { contentType: 'video/mp4', size: 1, key: 'uploads/victim' })

    expect(first.key).toMatch(UPLOAD_KEY)
    expect(second.key).toMatch(UPLOAD_KEY)
    expect(first.key).not.toBe(second.key)
  })

  it.each([
    ['a type outside the allow-list', { contentType: 'application/zip', size: 10 }],
    ['a file over 2 GB', { contentType: 'video/mp4', size: 3 * 1024 ** 3 }],
    ['an empty file', { contentType: 'video/mp4', size: 0 }],
    ['a size that is not an integer', { contentType: 'video/mp4', size: 1.5 }],
    ['a size sent as a string', { contentType: 'video/mp4', size: '5' }],
    ['no announcement at all', {}]
  ])('refuses %s with a 400 and signs nothing', async (_name, body) => {
    const app = await createTestApp()

    const response = await post(app, '/uploads/sign', body)

    expect(response.statusCode).toBe(400)
    expect(response.json()).toEqual({ error: 'Bad Request' })
    expect(s3.requests).toEqual([])
  })
})

describe('sign, upload, complete', () => {
  it('records the object the bucket holds, and a fresh instance can finish what another started', async () => {
    const signer = await createTestApp()
    const target = await sign(signer, { contentType: 'video/mp4', size: 11 })

    const put = await upload(target, 'hello world')
    expect(put.status).toBe(200)

    // A new boot shares nothing with the first one: the bucket is the only state between the two calls.
    const finisher = await createTestApp()
    const response = await post(finisher, '/uploads/complete', { key: target.key, title: 'My cat' })

    expect(response.statusCode).toBe(201)
    expect(response.json()).toEqual({ key: target.key, title: 'My cat', size: 11, contentType: 'video/mp4' })
  })

  it('does not accept a body of another length than the one signed', async () => {
    const app = await createTestApp()
    const target = await sign(app, { contentType: 'video/mp4', size: 11 })

    const put = await upload(target, 'short')

    expect(put.status).toBe(403)
    expect((await post(app, '/uploads/complete', { key: target.key, title: 'x' })).statusCode).toBe(400)
  })

  it('refuses a key that was signed but never uploaded', async () => {
    const app = await createTestApp()
    const target = await sign(app, { contentType: 'video/mp4', size: 11 })

    const response = await post(app, '/uploads/complete', { key: target.key, title: 'x' })

    expect(response.statusCode).toBe(400)
    expect(response.json()).toEqual({ error: 'Bad Request' })
  })

  it.each([
    ['outside uploads/', 'secrets/passwords'],
    ['walking out of uploads/', 'uploads/../secrets/passwords'],
    ['not a key the server hands out', 'uploads/anything'],
    ['empty', ''],
    ['not a string', 42]
  ])('refuses a key %s without asking the bucket', async (_name, key) => {
    const app = await createTestApp()

    const response = await post(app, '/uploads/complete', { key, title: 'x' })

    expect(response.statusCode).toBe(400)
    expect(s3.requests).toEqual([])
  })

  it('does not accept a body of another type than the one signed', async () => {
    const app = await createTestApp()
    const target = await sign(app, { contentType: 'video/mp4', size: 4 })

    // The S3 driver signs the Content-Type it was given: storage refuses any other one.
    const put = await upload(target, 'PK\u0003\u0004', { 'content-type': 'application/zip' })

    expect(put.status).toBe(403)
    expect(s3.objects.has(target.key)).toBe(false)
    expect((await post(app, '/uploads/complete', { key: target.key, title: 'x' })).statusCode).toBe(400)
  })

  it('deletes and refuses an object whose type is not allowed, however it got there', async () => {
    const app = await createTestApp()
    const key = `uploads/${crypto.randomUUID()}`
    // What a disk that cannot bind the type (Azure Blob) would let through: /complete still checks.
    s3.putVirtual(key, 4, 'application/zip')

    const response = await post(app, '/uploads/complete', { key, title: 'x' })

    expect(response.statusCode).toBe(400)
    expect(s3.objects.has(key)).toBe(false)
  })

  it('deletes and refuses an object larger than the limit', async () => {
    const app = await createTestApp()
    const key = `uploads/${crypto.randomUUID()}`
    s3.putVirtual(key, 3 * 1024 ** 3, 'video/mp4')

    const response = await post(app, '/uploads/complete', { key, title: 'x' })

    expect(response.statusCode).toBe(400)
    expect(s3.objects.has(key)).toBe(false)
  })

  it('answers 5xx, not "no such upload", when the bucket cannot be read', async () => {
    const app = await createTestApp()
    s3.denyHead = true

    const response = await post(app, '/uploads/complete', { key: `uploads/${crypto.randomUUID()}`, title: 'x' })

    expect(response.statusCode).toBe(500)
  })
})
