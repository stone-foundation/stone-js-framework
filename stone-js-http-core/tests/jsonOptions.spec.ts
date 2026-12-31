import { JsonResponse } from '../src/JsonResponse'
import { JsonpResponse } from '../src/JsonpResponse'
import { IncomingHttpEvent } from '../src/IncomingHttpEvent'

const event = (): IncomingHttpEvent => IncomingHttpEvent.create({
  ip: '127.0.0.1',
  source: {} as any,
  url: new URL('http://localhost/data?callback=cb')
})

/** A container that holds a blueprint with the given `stone.*` values, as the kernel's does. */
const containerWith = (values: Record<string, unknown>): any => ({
  make: () => ({ get: (key: string, fallback?: unknown) => values[key] ?? fallback })
})

describe('JsonResponse writes its content with the stone.http.json options of the application', () => {
  const content = { note: '<b>a & b</b>', nested: { id: 1 } }

  it('escapes <, > and & when `escape` is on, as any other response does', async () => {
    // Measured before the fix: the options were ignored and the text was written as it came.
    const escaped = await JsonResponse.create<JsonResponse>({ content }).prepare(event(), containerWith({ 'stone.http.json': { escape: true } }))
    const plain = await JsonResponse.create<JsonResponse>({ content }).prepare(event(), containerWith({}))

    expect(escaped.content).toContain(String.raw`\u003cb\u003ea \u0026 b\u003c/b\u003e`)
    expect(plain.content).toContain('<b>a & b</b>')
  })

  it('indents with `spaces` and filters with `replacer`', async () => {
    const response = await JsonResponse.create<JsonResponse>({ content }).prepare(event(), containerWith({ 'stone.http.json': { spaces: 2, replacer: ['note'] } }))

    expect(response.content).toBe('{\n  "note": "<b>a & b</b>"\n}')
  })

  it('still writes the content when it has no container, hence no options', async () => {
    const response = await JsonResponse.create<JsonResponse>({ content }).prepare(event())

    expect(JSON.parse(String(response.content))).toEqual(content)
  })

  it('leaves a content that is already text as it is', async () => {
    const response = await JsonResponse.create<JsonResponse>({ content: '{"already":"text"}' }).prepare(event(), containerWith({ 'stone.http.json': { spaces: 4 } }))

    expect(response.content).toBe('{"already":"text"}')
  })
})

describe('JsonpResponse writes its content with the stone.http.json options of the application', () => {
  it('escapes, indents and filters the object it wraps in the callback', async () => {
    const container = containerWith({ 'stone.http.jsonp.callback.name': 'callback', 'stone.http.json': { escape: true, spaces: 1, replacer: ['note'] } })
    const response = await JsonpResponse.create<JsonpResponse>({ content: { note: '<b>', secret: 'x' } }).prepare(event(), container)

    expect(response.content).toBe(String.raw`/**/ typeof cb === 'function' && cb({
 "note": "\u003cb\u003e"
});`)
  })

  it('still writes the content when it has no container, hence no options', async () => {
    const response = await JsonpResponse.create<JsonpResponse>({ content: { note: 1 } }).setCallback('cb').prepare(event())

    expect(response.content).toBe(`/**/ typeof cb === 'function' && cb({"note":1});`)
  })

  it('leaves a content that is already text as it is', async () => {
    const response = await JsonpResponse.create<JsonpResponse>({ content: '{"a":1}' }).setCallback('cb').prepare(event(), containerWith({ 'stone.http.json': { spaces: 4 } }))

    expect(response.content).toBe(`/**/ typeof cb === 'function' && cb({"a":1});`)
  })
})
