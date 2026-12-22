import * as Env from '../src/Env'
import { EnvError } from '../src/EnvError'

const read = (raw: string, options?: Parameters<typeof Env.getObject>[1]): Record<string, any> | undefined => {
  process.env.GET_OBJECT_VALUE = raw
  Env.clearCache()
  return options === undefined ? Env.getObject('GET_OBJECT_VALUE') : Env.getObject('GET_OBJECT_VALUE', options)
}

const thrownBy = (fn: () => unknown): unknown => {
  try {
    fn()
  } catch (error) {
    return error
  }
}

describe('Env.getObject', () => {
  beforeEach(() => {
    Env.clearCache()
    delete process.env.GET_OBJECT_VALUE
  })

  afterEach(() => {
    delete process.env.GET_OBJECT_VALUE
  })

  describe('a value that holds colons', () => {
    it('splits each entry on its first colon only', () => {
      expect(read('url:https://example.com:8080')).toEqual({ url: 'https://example.com:8080' })
    })

    it('keeps host:port values whole, next to other entries', () => {
      expect(read('db:localhost:5432,cache:127.0.0.1:6379,name:app'))
        .toEqual({ db: 'localhost:5432', cache: '127.0.0.1:6379', name: 'app' })
    })

    it('keeps a value that is only colons', () => {
      expect(read('sep:::')).toEqual({ sep: '::' })
    })

    it('trims the key and the value, not what is inside the value', () => {
      expect(read(' url : https://example.com:8080 , name : my app ')).toEqual({ url: 'https://example.com:8080', name: 'my app' })
    })
  })

  describe('an empty value', () => {
    it('stays an empty string, never the number 0', () => {
      expect(read('prefix:')).toEqual({ prefix: '' })
    })

    it('stays an empty string when only blanks follow the colon', () => {
      expect(read('prefix:   ,port:80')).toEqual({ prefix: '', port: 80 })
    })
  })

  describe('numbers and booleans', () => {
    it('reads 1 and 0 as numbers, as any other digit', () => {
      expect(read('retries:1,port:0,count:10')).toEqual({ retries: 1, port: 0, count: 10 })
    })

    it('reads signed and decimal numbers as numbers', () => {
      expect(read('offset:-3,ratio:0.5,big:1e3')).toEqual({ offset: -3, ratio: 0.5, big: 1000 })
    })

    it('reads only true and false as booleans, whatever their case', () => {
      expect(read('a:true,b:false,c:TRUE,d:False')).toEqual({ a: true, b: false, c: true, d: false })
    })

    it('keeps anything else as the string it is', () => {
      expect(read('a:yes,b:no,c:on,d:1.2.3,e:12px')).toEqual({ a: 'yes', b: 'no', c: 'on', d: '1.2.3', e: '12px' })
    })

    it('keeps the number type of 1 and 0 where getBoolean would read them as booleans', () => {
      const parsed = read('flag:1,off:0')

      expect(typeof parsed?.flag).toBe('number')
      expect(typeof parsed?.off).toBe('number')
    })
  })

  describe('an entry that is not key:value', () => {
    it.each([
      ['an entry without a colon', 'flag'],
      ['a trailing separator', 'a:1,'],
      ['an empty entry between two others', 'a:1,,b:2'],
      ['a good entry followed by one without a colon', 'a:1,flag'],
      ['a lone separator', ',']
    ])('throws an EnvError, not a TypeError, for %s', (_label, raw) => {
      const thrown = thrownBy(() => read(raw))

      expect(thrown).toBeInstanceOf(EnvError)
      expect(thrown).not.toBeInstanceOf(TypeError)
      expect((thrown as Error).message).toContain('Value for GET_OBJECT_VALUE must be a list of key:value pairs')
    })

    it('does not write the offending entry into the error message', () => {
      const thrown = thrownBy(() => read('a:1,s3cr3t-token-without-colon'))

      expect(thrown).toBeInstanceOf(EnvError)
      expect((thrown as Error).message).not.toContain('s3cr3t-token-without-colon')
    })
  })

  describe('what did not change', () => {
    it('reads the usual key:value list', () => {
      expect(read('key1:value1,key2:42,key3:true')).toEqual({ key1: 'value1', key2: 42, key3: true })
    })

    it('honors a custom separator', () => {
      expect(read('url:https://example.com:8080;retries:1', { separator: ';' })).toEqual({ url: 'https://example.com:8080', retries: 1 })
    })

    it('returns the default when the variable is not set', () => {
      Env.clearCache()
      expect(Env.getObject('GET_OBJECT_VALUE', { default: { a: 1 } })).toEqual({ a: 1 })
    })

    it('still requires the variable when no default is given', () => {
      Env.clearCache()
      expect(() => Env.getObject('GET_OBJECT_VALUE')).toThrow('Value for GET_OBJECT_VALUE is required.')
    })

    it('reads through get() with the object type, with the same rules', () => {
      process.env.GET_OBJECT_VALUE = 'url:https://example.com:8080,retries:1,prefix:'
      Env.clearCache()

      expect(Env.get('GET_OBJECT_VALUE', { type: 'object' })).toEqual({ url: 'https://example.com:8080', retries: 1, prefix: '' })
    })
  })
})
