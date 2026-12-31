import { serveAlibabaApp, type RecordedLogs } from './serveApp'

/** A JSON body of about `size` bytes, as FC hands it over: already read, as a `Buffer`. */
const jsonOf = (size: number): Buffer => Buffer.from(JSON.stringify({ blob: 'x'.repeat(size) }))

const post = (body: Buffer): any => ({ method: 'POST', path: '/orders', headers: { host: 'example.test', 'content-type': 'application/json' }, body })

describe('the size of a request body (stone.http.body.limit)', () => {
  it('refuses a body beyond the default 100kb with 413, and the handler never runs', async () => {
    const handled = vi.fn(() => ({ saved: true }))
    const handle = await serveAlibabaApp(handled)

    const answer = await handle(post(jsonOf(5 * 1024 * 1024)))

    expect(answer.status).toBe(413)
    expect(handled).not.toHaveBeenCalled()
  })

  it('says, at the info level, which key raises the limit', async () => {
    const logs: RecordedLogs = { error: [], warn: [], info: [] }
    const handle = await serveAlibabaApp(() => ({ saved: true }), { logs })

    await handle(post(jsonOf(200 * 1024)))

    expect(logs.info.join('\n')).toContain('stone.http.body.limit')
    expect(logs.info.join('\n')).toContain('413')
  })

  it('accepts a body within the limit', async () => {
    const handle = await serveAlibabaApp((event: any) => ({ got: event.body.blob.length }))

    const answer = await handle(post(jsonOf(50 * 1024)))

    expect(answer.status).toBe(200)
    expect(JSON.parse(String(answer.body))).toEqual({ got: 50 * 1024 })
  })

  it('follows the limit the application configures', async () => {
    const blueprints = [{ stone: { http: { body: { limit: '1mb' } } } }] as any
    const handle = await serveAlibabaApp((event: any) => ({ got: event.body.blob.length }), { blueprints })

    const accepted = await handle(post(jsonOf(500 * 1024)))
    const refused = await handle(post(jsonOf(2 * 1024 * 1024)))

    expect(accepted.status).toBe(200)
    expect(refused.status).toBe(413)
  })

  it('does not limit a request that has no body', async () => {
    const handle = await serveAlibabaApp(() => ({ ok: true }))

    expect((await handle({})).status).toBe(200)
  })

  it('refuses to answer when the configured limit is not a size, rather than running without a limit', async () => {
    const logs: RecordedLogs = { error: [], warn: [], info: [] }
    const blueprints = [{ stone: { http: { body: { limit: 'a lot' } } } }] as any
    const handle = await serveAlibabaApp(() => ({ saved: true }), { logs, blueprints })

    const answer = await handle(post(jsonOf(10)))

    expect(answer.status).toBe(500)
    expect(logs.error.join('\n')).toContain('stone.http.body.limit')
  })
})
