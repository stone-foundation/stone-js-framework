import { OutgoingHttpResponse } from '@stone-js/http-core'
import { createTestApp, TestResponse } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

/**
 * The whole application, booted in memory and asked real questions, one host at a time.
 *
 * Nothing is mocked: `createTestApp()` discovers `app/**` and the event goes through the same kernel
 * production runs.
 */
const app = await createTestApp()
const get = async (url: string): Promise<TestResponse<OutgoingHttpResponse>> =>
  await app.send<OutgoingHttpResponse>(makeIncomingHttpEvent({ url }))

describe('tenant by subdomain', () => {
  it('serves each tenant its own data from the same route', async () => {
    const acme = await get('http://acme.example.com/dashboard')
    const globex = await get('http://globex.example.com/dashboard')

    expect(acme.statusCode).toBe(200)
    expect(acme.json()).toEqual({ id: 'acme', plan: 'enterprise', seats: 250 })
    expect(globex.statusCode).toBe(200)
    expect(globex.json()).toEqual({ id: 'globex', plan: 'team', seats: 12 })
  })

  it('answers JSON', async () => {
    const response = await get('http://acme.example.com/dashboard')

    expect(String(response.getHeader('content-type'))).toContain('application/json')
  })

  it('answers 404 for an unknown tenant and for the reserved host', async () => {
    expect((await get('http://initech.example.com/dashboard')).statusCode).toBe(404)
    expect((await get('http://admin.example.com/dashboard')).statusCode).toBe(404)
  })

  it.each([
    ['another domain', 'http://acme.other.org/dashboard'],
    ['a domain that only starts like ours', 'http://acme.example.com.other.org/dashboard'],
    ['the bare domain', 'http://example.com/dashboard'],
    ['a deeper subdomain', 'http://a.acme.example.com/dashboard'],
    ['a host with no tenant label at all', 'http://localhost/dashboard']
  ])('answers 404 for %s, and no tenant data leaks', async (_name, url) => {
    const response = await get(url)

    expect(response.statusCode).toBe(404)
    expect(response.text()).not.toContain('enterprise')
    expect(response.text()).not.toContain('seats')
  })

  it('reads the host as the adapter gives it: no port, any letter case', async () => {
    expect((await get('http://acme.example.com:3000/dashboard')).json()).toMatchObject({ id: 'acme' })
    expect((await get('http://GLOBEX.Example.COM/dashboard')).json()).toMatchObject({ id: 'globex' })
  })

  it('keeps the admin surface on its own host', async () => {
    const admin = await get('http://admin.example.com/admin')

    expect(admin.statusCode).toBe(200)
    expect(admin.json()).toEqual({ surface: 'admin' })
    expect((await get('http://acme.example.com/admin')).statusCode).toBe(404)
    expect((await get('http://globex.example.com/admin')).statusCode).toBe(404)
  })

  it('matches the admin host on any port, as a development server receives it', async () => {
    expect((await get('http://admin.example.com:3000/admin')).json()).toEqual({ surface: 'admin' })
    expect((await get('http://admin-example.com/admin')).statusCode).toBe(404)
  })

  it('never lets a query string choose the tenant', async () => {
    const forged = await get('http://acme.example.com/dashboard?tenant=globex')
    const unknownHost = await get('http://nobody.other.org/dashboard?tenant=globex')

    expect(forged.json()).toMatchObject({ id: 'acme' })
    expect(unknownHost.statusCode).toBe(404)
  })

  it('never lets a body or a header choose the tenant', async () => {
    const forged = await app.send<OutgoingHttpResponse>(makeIncomingHttpEvent({
      url: 'http://acme.example.com/dashboard',
      headers: { 'x-tenant': 'globex', 'x-forwarded-host': 'globex.example.com' },
      body: { tenant: 'globex' }
    }))

    expect(forged.json()).toMatchObject({ id: 'acme' })
  })

  it('keeps simultaneous requests apart', async () => {
    const ids = Array.from({ length: 40 }, (_, i) => (i % 2 === 0 ? 'acme' : 'globex'))
    const replies = await Promise.all(ids.map(async (id) => await get('http://' + id + '.example.com/dashboard')))

    expect(replies.map((reply) => reply.json<{ id: string }>().id)).toEqual(ids)
  })
})
