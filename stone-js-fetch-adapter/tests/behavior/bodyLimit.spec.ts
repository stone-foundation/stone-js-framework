import { serveFetchApp, type RecordedLogs } from './serveApp'

/** A JSON body of about `size` bytes. */
const jsonOf = (size: number): string => JSON.stringify({ blob: 'x'.repeat(size) })

const post = (body: BodyInit, headers: Record<string, string> = { 'content-type': 'application/json' }): Request =>
  new Request('https://example.test/orders', { method: 'POST', headers, body, duplex: 'half' } as RequestInit)

describe('the size of a request body (stone.http.body.limit)', () => {
  it('refuses a body beyond the default 100kb with 413, and the handler never runs', async () => {
    const handled = vi.fn(() => ({ saved: true }))
    const handle = await serveFetchApp(handled)

    const response = await handle(post(jsonOf(5 * 1024 * 1024)))

    expect(response.status).toBe(413)
    expect(handled).not.toHaveBeenCalled()
  })

  it('says, at the info level, which key raises the limit', async () => {
    const logs: RecordedLogs = { error: [], warn: [], info: [] }
    const handle = await serveFetchApp(() => ({ saved: true }), { logs })

    await handle(post(jsonOf(200 * 1024)))

    expect(logs.info.join('\n')).toContain('stone.http.body.limit')
    expect(logs.info.join('\n')).toContain('413')
  })

  it('accepts a body within the limit', async () => {
    const handle = await serveFetchApp((event: any) => ({ got: event.body.blob.length }))

    const response = await handle(post(jsonOf(50 * 1024)))

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ got: 50 * 1024 })
  })

  it('follows the limit the application configures', async () => {
    const blueprints = [{ stone: { http: { body: { limit: '1mb' } } } }] as any
    const handle = await serveFetchApp((event: any) => ({ got: event.body.blob.length }), { blueprints })

    const accepted = await handle(post(jsonOf(500 * 1024)))
    const refused = await handle(post(jsonOf(2 * 1024 * 1024)))

    expect(accepted.status).toBe(200)
    expect(refused.status).toBe(413)
  })

  it('refuses a body that does not say how long it is, as soon as it is beyond the limit, without reading it all', async () => {
    let pulled = 0
    const chunk = new TextEncoder().encode('x'.repeat(64 * 1024))
    const endless = new ReadableStream<Uint8Array>({
      pull (controller) {
        pulled += chunk.byteLength
        if (pulled > 64 * 1024 * 1024) { controller.close() } else { controller.enqueue(chunk) }
      }
    })
    const handle = await serveFetchApp(() => ({ saved: true }))

    const response = await handle(post(endless, { 'content-type': 'application/octet-stream' }))

    expect(response.status).toBe(413)
    expect(pulled).toBeLessThan(2 * 1024 * 1024)
  })

  it('refuses a body whose content-length is already beyond the limit before reading any of it', async () => {
    let pulled = 0
    const body = new ReadableStream<Uint8Array>({ pull (controller) { pulled++; if (pulled > 1000) { controller.close() } else { controller.enqueue(new Uint8Array(10)) } } })
    const handle = await serveFetchApp(() => ({ saved: true }))

    const response = await handle(post(body, { 'content-type': 'application/octet-stream', 'content-length': String(10 * 1024 * 1024) }))

    expect(response.status).toBe(413)
    expect(pulled).toBeLessThanOrEqual(1)
  })

  it('does not limit a request that has no body', async () => {
    const handle = await serveFetchApp(() => ({ ok: true }))

    expect((await handle(new Request('https://example.test/orders'))).status).toBe(200)
  })

  it('refuses to answer when the configured limit is not a size, rather than running without a limit', async () => {
    const logs: RecordedLogs = { error: [], warn: [], info: [] }
    const blueprints = [{ stone: { http: { body: { limit: 'a lot' } } } }] as any
    const handle = await serveFetchApp(() => ({ saved: true }), { logs, blueprints })

    const response = await handle(post(jsonOf(10)))

    expect(response.status).toBe(500)
    expect(logs.error.join('\n')).toContain('stone.http.body.limit')
  })
})
