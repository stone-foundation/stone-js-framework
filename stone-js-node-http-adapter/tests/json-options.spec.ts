import { IBlueprint } from '@stone-js/core'
import { httpCoreBlueprint, jsonHttpResponse, jsonpHttpResponse, createHttpResponse } from '@stone-js/http-core'
import { RunningApp, send, serveHandler } from './helpers/serveApp'

const DATA = { note: '<b>Ada</b> & Bob', secret: 'hunter2', count: 1 }

describe('the stone.http.json options, on a real server', () => {
  let app: RunningApp | undefined

  afterEach(async () => {
    await app?.stop()
    app = undefined
  })

  /** What the client receives for `GET /<name>`, with the application's JSON options as the test says. */
  const answer = async (name: string, options: Record<string, unknown> | undefined = undefined): Promise<string> => {
    app = await serveHandler((event: any) => {
      switch (event.pathname) {
        case '/json': return jsonHttpResponse(DATA)
        case '/plain': return DATA
        case '/created': return createHttpResponse(DATA)
        case '/jsonp': return jsonpHttpResponse(DATA)
        default: return 'not found'
      }
    }, {
      blueprints: [httpCoreBlueprint as any],
      configure: (blueprint: IBlueprint) => { options !== undefined && blueprint.set('stone.http.json', options) }
    })

    return (await send(`${app.url}/${name}`)).body.toString()
  }

  it('writes a JSON response the way it writes any object: `<`, `>` and `&` escaped by default', async () => {
    // Measured before the fix: `jsonHttpResponse(data)` was the only one of the three that sent the
    // text as it was, `<b>Ada</b> & Bob`, while the same object returned from the handler, or given to
    // `createHttpResponse`, was escaped.
    const bodies = [await answer('json'), await answer('plain'), await answer('created')]

    expect(bodies[0]).toBe(bodies[1])
    expect(bodies[0]).toBe(bodies[2])
    expect(bodies[0]).toContain(String.raw`\u003cb\u003eAda\u003c/b\u003e \u0026 Bob`)
    expect(JSON.parse(bodies[0])).toEqual(DATA)
  })

  it('leaves the text alone when the application turns the escaping off', async () => {
    expect(await answer('json', { escape: false })).toContain('<b>Ada</b> & Bob')
  })

  it('indents a JSON response with `spaces`', async () => {
    const body = await answer('json', { escape: true, spaces: '  ' })

    expect(body).toContain('{\n  "note"')
    expect(body).toBe(await answer('plain', { escape: true, spaces: '  ' }))
  })

  it('runs the `replacer` over a JSON response, as it does over any object', async () => {
    const replacer = (key: string, value: unknown): unknown => key === 'secret' ? undefined : value

    const body = JSON.parse(await answer('json', { escape: true, replacer }))

    expect(body).toEqual({ note: '<b>Ada</b> & Bob', count: 1 })
  })

  it('applies the same options to the JSON that a JSONP response falls back to', async () => {
    const body = await answer('jsonp?callback=', { escape: true, spaces: '  ' })

    expect(body).toContain(String.raw`\u003cb\u003eAda`)
    expect(body).toContain('{\n  "note"')
  })
})
