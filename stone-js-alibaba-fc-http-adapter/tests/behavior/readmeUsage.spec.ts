import { readFileSync } from 'node:fs'
import { codeBlocks, runSnippet, type SnippetModules } from './readmeSnippets'

/** The FC request of a `GET /tasks`, as the HTTP trigger hands it to the function (the body is a `Buffer`). */
const request = {
  method: 'GET',
  url: '/tasks',
  path: '/tasks',
  headers: { host: '1234567890.eu-central-1.fc.aliyuncs.com', 'user-agent': 'curl/8.4.0' },
  clientIP: '203.0.113.7',
  body: Buffer.alloc(0)
}

/** The imperative response FC hands the function: the status and the body are what the client gets. */
const response = (): { statusCode?: number, headers: Record<string, unknown>, body?: string | Buffer } & Record<string, any> => {
  const out: any = {
    headers: {},
    setStatusCode: (code: number) => { out.statusCode = code },
    setHeader: (key: string, value: unknown) => { out.headers[key] = value },
    send: (body?: string | Buffer) => { out.body = body }
  }
  return out
}

/** What the snippets import: this package is read from its sources, the others from their builds. */
const modules = (more: SnippetModules = {}): SnippetModules => ({
  '@stone-js/core': async () => await import('@stone-js/core'),
  '@stone-js/router': async () => await import('@stone-js/router'),
  '@stone-js/alibaba-fc-http-adapter': async () => ({
    ...await import('../../src/decorators/AlibabaFcHttp'),
    ...await import('../../src/options/AlibabaFcHttpAdapterBlueprint')
  }),
  ...more
})

/**
 * The "Usage" section of the README, run as written: the three snippets are read from the README
 * itself, compiled the way the build compiles them, and executed on the real adapter, router and
 * kernel with an FC request shaped like the platform's own. The README and the test cannot drift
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

  it('Declarative (decorator): the function entry exports a handler that answers an FC request', async () => {
    const { Application } = await runSnippet(declarative, modules())
    const { handler } = await runSnippet(entry, modules({ './Application': () => ({ Application }) }))
    const resp = response()

    await handler(request, resp, {})

    // The app has no route: the router answers, which is what shows the whole path is wired.
    expect(resp.statusCode).toBe(404)
  })

  it('Imperative (blueprint): the function entry, with `App` in place of `Application`, exports a handler that answers an FC request', async () => {
    const { App } = await runSnippet(imperative, modules())
    const { handler } = await runSnippet(entry.replaceAll('Application', 'App'), modules({ './App': () => ({ App }) }))
    const resp = response()

    await handler(request, resp, {})

    expect(resp.statusCode).toBe(404)
  })
})
