import { IBlueprint } from '@stone-js/core'

/**
 * The proxy list decides which forwarded host the adapter believes, so what lands on the blueprint
 * is what a client can or cannot forge. This runs the real configuration against a plain value store.
 *
 * `@stone-js/env` reads each variable once and remembers it for the life of the process, so every
 * case loads the configuration afresh.
 */
const configured = async (): Promise<unknown> => {
  vi.resetModules()
  const { ProxyConfiguration } = await import('../app/ProxyConfiguration')

  const store = new Map<string, unknown>()
  const blueprint = { set: (key: string, value: unknown) => { store.set(key, value); return blueprint } }
  new ProxyConfiguration().configure(blueprint as unknown as IBlueprint)

  return store.get('stone.http.proxies.trustedIp')
}

describe('ProxyConfiguration', () => {
  afterEach(() => {
    delete process.env.TRUSTED_PROXY_IPS
  })

  it('believes no forwarded host by default', async () => {
    expect(await configured()).toEqual([])
  })

  it('believes the ranges named in TRUSTED_PROXY_IPS, and nothing else', async () => {
    process.env.TRUSTED_PROXY_IPS = ' 10.0.0.0/8 , 192.168.0.1 ,'

    expect(await configured()).toEqual(['10.0.0.0/8', '192.168.0.1'])
  })
})
