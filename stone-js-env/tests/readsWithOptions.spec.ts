import { readFileSync } from 'node:fs'
import * as Env from '../src/Env'

describe('Env reads, with options', () => {
  beforeEach(() => {
    delete process.env.CACHE_KEY_UNSET
    delete process.env.CACHE_KEY_SET
  })

  afterEach(() => {
    delete process.env.CACHE_KEY_SET
  })

  it('does not let a default read earlier satisfy a later required read of the same variable', () => {
    expect(Env.getString('CACHE_KEY_UNSET', { default: 'a' })).toBe('a')

    // The variable is not set and this read asks for it to be required: it must throw, as a fresh read does.
    const outcome = (): { returned: unknown } | { thrown: Error } => {
      try {
        return { returned: Env.getString('CACHE_KEY_UNSET', { optional: false }) }
      } catch (error) {
        return { thrown: error as Error }
      }
    }

    expect(outcome()).toEqual({ thrown: expect.objectContaining({ name: 'EnvError', message: 'Value for CACHE_KEY_UNSET is required.' }) })
  })

  it('does not let a read that failed be answered by a default read later', () => {
    expect(() => Env.getString('CACHE_KEY_UNSET', { optional: false })).toThrow('Value for CACHE_KEY_UNSET is required.')
    expect(Env.getString('CACHE_KEY_UNSET', { default: 'a' })).toBe('a')
  })

  it('reads a variable again when the default asked for changes', () => {
    expect(Env.getString('CACHE_KEY_UNSET', 'a')).toBe('a')
    expect(Env.getString('CACHE_KEY_UNSET', 'b')).toBe('b')
    expect(Env.getNumber('CACHE_KEY_UNSET', 1)).toBe(1)
    expect(Env.getNumber('CACHE_KEY_UNSET', 2)).toBe(2)
  })

  it('does not let a plain string read satisfy a later read that asks for a format', () => {
    process.env.CACHE_KEY_SET = 'not a url'

    expect(Env.getString('CACHE_KEY_SET')).toBe('not a url')
    expect(() => Env.getString('CACHE_KEY_SET', { format: 'url' })).toThrow('Value for CACHE_KEY_SET must be a valid URL.')
  })

  it('does not let an enum read satisfy a later enum read with other values', () => {
    process.env.CACHE_KEY_SET = 'a'

    expect(Env.getEnum('CACHE_KEY_SET', ['a', 'b'])).toBe('a')
    expect(() => Env.getEnum('CACHE_KEY_SET', ['c', 'd'])).toThrow('Value for CACHE_KEY_SET must be one of: c,d.')
  })

  it('answers every read from the environment as it is, with the same options', () => {
    process.env.CACHE_KEY_SET = 'first'
    expect(Env.getString('CACHE_KEY_SET', { default: 'a' })).toBe('first')

    process.env.CACHE_KEY_SET = 'second'
    expect(Env.getString('CACHE_KEY_SET', { default: 'a' })).toBe('second')

    delete process.env.CACHE_KEY_SET
    expect(Env.getString('CACHE_KEY_SET', { default: 'a' })).toBe('a')
  })

  it('answers every read from the environment as it is, whatever the order of the options', () => {
    process.env.CACHE_KEY_SET = 'first'
    expect(Env.getString('CACHE_KEY_SET', { default: 'a', optional: true })).toBe('first')

    process.env.CACHE_KEY_SET = 'second'
    expect(Env.getString('CACHE_KEY_SET', { optional: true, default: 'a' })).toBe('second')
  })

  it('hands every read of a parsed value its own object, so one caller cannot change what another reads', () => {
    process.env.CACHE_KEY_SET = '{"name":"John","tags":["a"]}'

    const first = Env.getJson<{ name: string, tags: string[] }>('CACHE_KEY_SET')
    first.name = 'changed'
    first.tags.push('b')

    expect(Env.getJson('CACHE_KEY_SET')).toEqual({ name: 'John', tags: ['a'] })
  })

  it.each([
    ['bigints', 1n, 2n],
    ['symbols', Symbol('first'), Symbol('second')],
    ['functions', () => 'first', () => 'second']
  ])('returns the default it was given when it is %s', (_label, first, second) => {
    expect(Env.getString('CACHE_KEY_UNSET', { default: first })).toBe(first)
    expect(Env.getString('CACHE_KEY_UNSET', { default: second })).toBe(second)
  })

  it('answers a read whose default is circular', () => {
    const circular: Record<string, unknown> = {}
    circular.self = circular

    expect(Env.getJson('CACHE_KEY_UNSET', { default: circular })).toBe(circular)
    expect(Env.getJson('CACHE_KEY_UNSET', { default: circular })).toBe(circular)
  })

  it('reads the same variable as a string, then as a number', () => {
    process.env.CACHE_KEY_SET = '8080'

    expect(Env.getString('CACHE_KEY_SET')).toBe('8080')
    expect(Env.getNumber('CACHE_KEY_SET')).toBe(8080)
  })

  it('is written in plain text, so that git and grep read the file as text', () => {
    const source = readFileSync(new URL('../src/Env.ts', import.meta.url))

    expect(source.includes(0)).toBe(false)
  })
})

describe('Env.getEnum and the options of its caller', () => {
  beforeEach(() => {
    delete process.env.CACHE_KEY_UNSET
  })

  it('leaves the options object given as the enums untouched', () => {
    const options = Object.freeze({ optional: true, default: 'a' })

    expect(Env.getEnum('CACHE_KEY_UNSET', options)).toBe('a')
    expect(options).toEqual({ optional: true, default: 'a' })
  })

  it('leaves the options object given beside the enums untouched', () => {
    const options = Object.freeze({ separator: ';' })

    expect(Env.getEnum('CACHE_KEY_UNSET', ['a', 'b'], 'b', options)).toBe('b')
    expect(options).toEqual({ separator: ';' })
  })

  it('leaves the enums array untouched', () => {
    const enums = Object.freeze(['a', 'b']) as string[]

    expect(Env.getEnum('CACHE_KEY_UNSET', enums, 'a')).toBe('a')
    expect(enums).toEqual(['a', 'b'])
  })
})
