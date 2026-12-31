import { resolveBodyLimit } from '../src/utils'

describe('resolveBodyLimit (stone.http.body.limit)', () => {
  it('is 100kb when the application says nothing, the default of every HTTP adapter', () => {
    expect(resolveBodyLimit()).toBe(102400)
    expect(resolveBodyLimit({})).toBe(102400)
    expect(resolveBodyLimit({ limit: undefined })).toBe(102400)
  })

  it('reads a size written with a unit, in any case', () => {
    expect(resolveBodyLimit({ limit: '1mb' })).toBe(1024 ** 2)
    expect(resolveBodyLimit({ limit: '2MB' })).toBe(2 * 1024 ** 2)
    expect(resolveBodyLimit({ limit: '1.5kb' })).toBe(1536)
  })

  it('reads a number of bytes', () => {
    expect(resolveBodyLimit({ limit: 5000 })).toBe(5000)
  })

  it('throws when the value is not a size, and names the key, instead of running without a limit', () => {
    expect(() => resolveBodyLimit({ limit: 'a lot' })).toThrow('stone.http.body.limit')
    expect(() => resolveBodyLimit({ limit: {} })).toThrow('stone.http.body.limit')
    expect(() => resolveBodyLimit({ limit: -1 })).toThrow('stone.http.body.limit')
  })
})
