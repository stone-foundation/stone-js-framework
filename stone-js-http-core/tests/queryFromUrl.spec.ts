import { HttpMethods } from '../src/declarations'
import { IncomingHttpEvent, IncomingHttpEventOptions } from '../src/IncomingHttpEvent'

// An event built by hand from a URL, as a test (or an adapter that has only the URL) builds it. The
// URL is the request: its path, its query and its hash are one thing, and the event reads them as one.
const eventAt = (uri: string, options: Partial<IncomingHttpEventOptions> = {}): IncomingHttpEvent => IncomingHttpEvent.create({
  ip: '127.0.0.1',
  url: new URL(uri, 'http://localhost'),
  method: HttpMethods.GET,
  source: { rawEvent: {}, rawContext: {}, platform: 'test' } as any,
  ...options
})

describe('the query of an event whose queryString was not given', () => {
  it('reads it from the url, which carries it', () => {
    // Replayed on the real event: `url: '/?name=Ada'` answered an empty `query` while `path`, `uri`
    // and `url.search` all carried `?name=Ada`, so the event disagreed with itself.
    const event = eventAt('/?name=Ada&tag=a&tag=b&q=a%20b')

    expect(event.query.get('name')).toBe('Ada')
    expect(event.query.getAll('tag')).toEqual(['a', 'b'])
    expect(event.query.get('q')).toBe('a b')
    expect(event.path).toBe('/?name=Ada&tag=a&tag=b&q=a%20b')
  })

  it('reads it through every accessor that reads the query', () => {
    const event = eventAt('/search?name=Ada&page=2')

    expect(event.get('name')).toBe('Ada')
    expect(event.get('page')).toBe('2')
    expect(Object.fromEntries(event.query)).toEqual({ name: 'Ada', page: '2' })
  })

  it('leaves the hash out of it', () => {
    expect(Object.fromEntries(eventAt('/?a=1#b=2').query)).toEqual({ a: '1' })
  })

  it('is empty when the url carries none', () => {
    expect([...eventAt('/plain').query]).toEqual([])
    expect([...eventAt('/plain?').query]).toEqual([])
  })

  it('does not take what the body carries for the query', () => {
    expect([...eventAt('/plain', { body: { name: 'Ada' } }).query]).toEqual([])
  })
})

describe('the query of an event whose queryString was given', () => {
  it('reads the queryString, which an adapter passes as the platform delivered it', () => {
    expect(Object.fromEntries(eventAt('/?a=1', { queryString: 'b=2' }).query)).toEqual({ b: '2' })
  })

  it('reads an empty queryString as no query at all, whatever the url says', () => {
    expect([...eventAt('/?a=1', { queryString: '' }).query]).toEqual([])
  })

  it('reads a queryString that carries its leading question mark, as the Node adapter passes it', () => {
    expect(Object.fromEntries(eventAt('/', { queryString: '?name=Ada' }).query)).toEqual({ name: 'Ada' })
  })

  it('keeps the queryString as it was given, and undefined when it was not', () => {
    expect(eventAt('/?a=1', { queryString: 'a=1' }).queryString).toBe('a=1')
    expect(eventAt('/?a=1').queryString).toBeUndefined()
  })
})
