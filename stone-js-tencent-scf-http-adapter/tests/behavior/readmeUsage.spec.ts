import { readFileSync } from 'node:fs'
import { codeBlocks, runSnippet, type SnippetModules } from './readmeSnippets'

/** An API Gateway (proxy integration) event for `GET /tasks`, as the gateway delivers it to SCF. */
const gatewayEvent = {
  path: '/tasks',
  httpMethod: 'GET',
  headers: { Host: 'service-abc123-1250000000.gz.apigw.tencentcs.com', 'User-Agent': 'curl/8.4.0' },
  queryString: {},
  requestContext: { serviceId: 'service-abc123', path: '/tasks', httpMethod: 'GET', sourceIp: '203.0.113.7', stage: 'release' },
  body: '',
  isBase64Encoded: false
}

/** What the snippets import: this package is read from its sources, the others from their builds. */
const modules = (more: SnippetModules = {}): SnippetModules => ({
  '@stone-js/core': async () => await import('@stone-js/core'),
  '@stone-js/router': async () => await import('@stone-js/router'),
  '@stone-js/tencent-scf-http-adapter': async () => ({
    ...await import('../../src/decorators/TencentScfHttp'),
    ...await import('../../src/options/TencentScfHttpAdapterBlueprint')
  }),
  ...more
})

/**
 * The "Usage" section of the README, run as written: the three snippets are read from the README
 * itself, compiled the way the build compiles them, and executed on the real adapter, router and
 * kernel with a gateway event shaped like the platform's own. The README and the test cannot drift
 * apart, because the test has no copy of the snippets.
 */
describe('README: Usage', () => {
  const [declarative, imperative, entry] = codeBlocks('Usage')

  it('shows three snippets: the declarative form, the imperative form, and the function entry', () => {
    expect(codeBlocks('Usage')).toHaveLength(3)
  })

  it('is the README of an ES module, which is why the function entry is one too', () => {
    const { type } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf-8'))

    expect(type).toBe('module')
  })

  it('Declarative (decorator): the function entry exports a handler that answers a gateway event', async () => {
    const { Application } = await runSnippet(declarative, modules())
    const { main_handler: mainHandler } = await runSnippet(entry, modules({ './Application': () => ({ Application }) }))

    // The app has no route: the router answers, which is what shows the whole path is wired.
    expect(await mainHandler(gatewayEvent, {})).toMatchObject({ statusCode: 404 })
  })

  it('Imperative (blueprint): the function entry, with `App` in place of `Application`, exports a handler that answers a gateway event', async () => {
    const { App } = await runSnippet(imperative, modules())
    const { main_handler: mainHandler } = await runSnippet(entry.replaceAll('Application', 'App'), modules({ './App': () => ({ App }) }))

    expect(await mainHandler(gatewayEvent, {})).toMatchObject({ statusCode: 404 })
  })
})
