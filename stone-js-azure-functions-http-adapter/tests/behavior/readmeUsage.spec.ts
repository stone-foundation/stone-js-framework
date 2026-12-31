import { codeBlocks, runSnippet, type SnippetModules } from './readmeSnippets'

/** What the snippets import: this package is read from its sources, the others from their builds. */
const modules = (more: SnippetModules = {}): SnippetModules => ({
  '@stone-js/core': async () => await import('@stone-js/core'),
  '@stone-js/router': async () => await import('@stone-js/router'),
  '@stone-js/azure-functions-http-adapter': async () => ({
    ...await import('../../src/decorators/AzureFunctionsHttp'),
    ...await import('../../src/options/AzureFunctionsHttpAdapterBlueprint')
  }),
  ...more
})

/**
 * The "Usage" section of the README, run as written: the three snippets are read from the README
 * itself, compiled the way the build compiles them, and executed on the real adapter, router and
 * kernel with a real Web `Request`, which is what the Functions host hands an HTTP trigger. The
 * platform's own SDK (`@azure/functions`) is the one thing not run: a stand-in records what the
 * entry registers with `app.http(...)`, and the registered handler is then invoked. The README and the
 * test cannot drift apart, because the test has no copy of the snippets.
 */
describe('README: Usage', () => {
  const [declarative, imperative, entry] = codeBlocks('Usage')

  /** Runs the entry snippet against the stand-in SDK, and returns what it registered with `app.http`. */
  async function register (code: string, module: Record<string, unknown>, path: string): Promise<{ name: string, options: any }> {
    const registered: Array<{ name: string, options: any }> = []
    const sdk = { app: { http: (name: string, options: any) => { registered.push({ name, options }) } } }

    await runSnippet(code, modules({ '@azure/functions': () => sdk, [path]: () => module }))

    expect(registered).toHaveLength(1)

    return registered[0]
  }

  it('shows three snippets: the declarative form, the imperative form, and the function entry', () => {
    expect(codeBlocks('Usage')).toHaveLength(3)
  })

  it('Declarative (decorator): the entry registers a handler that answers an HTTP trigger', async () => {
    const { Application } = await runSnippet(declarative, modules())

    const { name, options } = await register(entry, { Application }, './Application')
    const response = await options.handler(new Request('https://tasks.azurewebsites.net/api/tasks'), {})

    expect(name).toBe('stone')
    expect(options).toMatchObject({ methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], authLevel: 'anonymous', route: '{*path}' })
    // The app has no route: the router answers, which is what shows the whole path is wired.
    expect(response.status).toBe(404)
  })

  it('Imperative (blueprint): the entry, with `App` in place of `Application`, registers a handler that answers an HTTP trigger', async () => {
    const { App } = await runSnippet(imperative, modules())

    const { options } = await register(entry.replaceAll('Application', 'App'), { App }, './App')
    const response = await options.handler(new Request('https://tasks.azurewebsites.net/api/tasks'), {})

    expect(response.status).toBe(404)
  })
})
