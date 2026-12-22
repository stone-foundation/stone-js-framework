import * as Env from '../src/Env'
import { EnvError } from '../src/EnvError'

const thrownBy = (fn: () => unknown): unknown => {
  try {
    fn()
  } catch (error) {
    return error
  }
}

describe('Env.getEnum keeps its enumeration', () => {
  beforeEach(() => {
    Env.clearCache()
    delete process.env.GET_ENUM_VALUE
  })

  afterEach(() => {
    delete process.env.GET_ENUM_VALUE
  })

  describe('a value outside the enumeration is refused, whether or not a default is given', () => {
    it('refuses it with a default in the array form', () => {
      process.env.GET_ENUM_VALUE = 'zzz'

      expect(() => Env.getEnum('GET_ENUM_VALUE', ['a', 'b'], 'a'))
        .toThrow('Value for GET_ENUM_VALUE must be one of: a,b. Received: z***(3 chars)')
    })

    it('refuses it with a default in the object form', () => {
      process.env.GET_ENUM_VALUE = 'zzz'

      expect(() => Env.getEnum('GET_ENUM_VALUE', { enums: ['a', 'b'], default: 'a' })).toThrow(EnvError)
    })

    it('refuses it when the read is only marked optional', () => {
      process.env.GET_ENUM_VALUE = 'zzz'

      expect(() => Env.getEnum('GET_ENUM_VALUE', { enums: ['a', 'b'], optional: true })).toThrow(EnvError)
      expect(() => Env.getEnum('GET_ENUM_VALUE', { enums: ['a', 'b'], optional: true, default: 'a' })).toThrow(EnvError)
    })

    it('refuses it with the same error as when there is no default', () => {
      process.env.GET_ENUM_VALUE = 'zzz'

      const withoutDefault = thrownBy(() => Env.getEnum('GET_ENUM_VALUE', ['a', 'b'])) as Error
      const withDefault = thrownBy(() => Env.getEnum('GET_ENUM_VALUE', ['a', 'b'], 'a')) as Error

      expect(withoutDefault).toBeInstanceOf(EnvError)
      expect(withDefault).toBeInstanceOf(EnvError)
      expect(withDefault.message).toBe(withoutDefault.message)
    })

    it('does not write the refused value into the error message', () => {
      process.env.GET_ENUM_VALUE = 'a-secret-value'

      const error = thrownBy(() => Env.getEnum('GET_ENUM_VALUE', ['a', 'b'], 'a')) as Error

      expect(error.message).not.toContain('a-secret-value')
    })

    it('refuses an empty value that is not one of the values, as it refuses any other', () => {
      process.env.GET_ENUM_VALUE = ''

      expect(() => Env.getEnum('GET_ENUM_VALUE', ['a', 'b'], 'a'))
        .toThrow('Value for GET_ENUM_VALUE must be one of: a,b. Received: <empty>')
    })

    it('accepts an empty value when the enumeration holds it', () => {
      process.env.GET_ENUM_VALUE = ''

      expect(Env.getEnum('GET_ENUM_VALUE', ['', 'a'], 'a')).toBe('')
    })

    it('refuses every value when no enumeration is given, with or without a default, as it always did without one', () => {
      process.env.GET_ENUM_VALUE = 'a'

      expect(() => Env.getEnum('GET_ENUM_VALUE', {})).toThrow(EnvError)
      expect(() => Env.getEnum('GET_ENUM_VALUE', { default: 'a' })).toThrow(EnvError)
    })

    it('does not remember a refusal: the variable is read again once it is fixed', () => {
      process.env.GET_ENUM_VALUE = 'zzz'
      expect(() => Env.getEnum('GET_ENUM_VALUE', ['a', 'b'], 'a')).toThrow(EnvError)

      process.env.GET_ENUM_VALUE = 'b'
      expect(Env.getEnum('GET_ENUM_VALUE', ['a', 'b'], 'a')).toBe('b')
    })
  })

  describe('what did not change', () => {
    it('returns a value that is one of the values, with a default', () => {
      process.env.GET_ENUM_VALUE = 'b'

      expect(Env.getEnum('GET_ENUM_VALUE', ['a', 'b'], 'a')).toBe('b')
      expect(Env.getEnum('GET_ENUM_VALUE', { enums: ['a', 'b'], default: 'a' })).toBe('b')
      expect(Env.getEnum('GET_ENUM_VALUE', { enums: ['a', 'b'], optional: true })).toBe('b')
    })

    it('returns a value that is one of the values, without a default', () => {
      process.env.GET_ENUM_VALUE = 'b'

      expect(Env.getEnum('GET_ENUM_VALUE', ['a', 'b'])).toBe('b')
    })

    it('returns the default when the variable is not set', () => {
      expect(Env.getEnum('GET_ENUM_VALUE', ['a', 'b'], 'b')).toBe('b')
      expect(Env.getEnum('GET_ENUM_VALUE', { enums: ['a', 'b'], default: 'b' })).toBe('b')
    })

    it('still requires the variable when no default is given', () => {
      expect(() => Env.getEnum('GET_ENUM_VALUE', ['a', 'b'])).toThrow('Value for GET_ENUM_VALUE is required.')
    })

    it('still refuses a value outside the enumeration when no default is given', () => {
      process.env.GET_ENUM_VALUE = 'zzz'

      expect(() => Env.getEnum('GET_ENUM_VALUE', ['a', 'b'])).toThrow('Value for GET_ENUM_VALUE must be one of: a,b.')
    })
  })

  describe('the arguments of the caller', () => {
    const deepFreeze = <T extends object>(value: T): T => {
      Object.values(value).forEach(inner => typeof inner === 'object' && inner !== null && deepFreeze(inner))
      return Object.freeze(value)
    }

    it('are not written to, whatever the form, whether the variable is set or not', () => {
      const enums = deepFreeze(['a', 'b']) as string[]
      const options = deepFreeze({ separator: ';' })
      const asObject = deepFreeze({ enums: ['a', 'b'], default: 'a' })

      for (const value of [undefined, 'b']) {
        Env.clearCache()
        if (value === undefined) delete process.env.GET_ENUM_VALUE
        else process.env.GET_ENUM_VALUE = value

        expect(Env.getEnum('GET_ENUM_VALUE', enums, 'a', options)).toBe(value ?? 'a')
        expect(Env.getEnum('GET_ENUM_VALUE', asObject)).toBe(value ?? 'a')
      }

      expect(enums).toEqual(['a', 'b'])
      expect(options).toEqual({ separator: ';' })
      expect(asObject).toEqual({ enums: ['a', 'b'], default: 'a' })
    })

    it('are not written to when the value is refused', () => {
      process.env.GET_ENUM_VALUE = 'zzz'
      const enums = deepFreeze(['a', 'b']) as string[]
      const options = deepFreeze({ separator: ';' })

      expect(() => Env.getEnum('GET_ENUM_VALUE', enums, 'a', options)).toThrow(EnvError)
      expect(enums).toEqual(['a', 'b'])
      expect(options).toEqual({ separator: ';' })
    })

    it('are read again at the next call when the caller changed them after the first one', () => {
      process.env.GET_ENUM_VALUE = 'c'
      const enums = ['a', 'b']

      expect(() => Env.getEnum('GET_ENUM_VALUE', enums, 'a')).toThrow(EnvError)

      enums.push('c')
      expect(Env.getEnum('GET_ENUM_VALUE', enums, 'a')).toBe('c')

      enums.pop()
      expect(() => Env.getEnum('GET_ENUM_VALUE', enums, 'a')).toThrow(EnvError)
    })

    it('give a default that the caller changed after the first call at the next one', () => {
      const options = { enums: ['a', 'b'], default: 'a' }

      expect(Env.getEnum('GET_ENUM_VALUE', options)).toBe('a')

      options.default = 'b'
      expect(Env.getEnum('GET_ENUM_VALUE', options)).toBe('b')
    })
  })
})

describe('Env.getArray, next to getEnum', () => {
  beforeEach(() => {
    Env.clearCache()
    delete process.env.GET_ENUM_VALUE
  })

  afterEach(() => {
    delete process.env.GET_ENUM_VALUE
  })

  it('returns the value split and trimmed, whatever the default', () => {
    process.env.GET_ENUM_VALUE = 'a, b ,zzz'

    expect(Env.getArray('GET_ENUM_VALUE')).toEqual(['a', 'b', 'zzz'])
    expect(Env.getArray('GET_ENUM_VALUE', { default: ['a'] })).toEqual(['a', 'b', 'zzz'])
  })

  it('returns the default when the variable is not set, and requires it when there is none', () => {
    expect(Env.getArray('GET_ENUM_VALUE', { default: ['a'] })).toEqual(['a'])
    expect(() => Env.getArray('GET_ENUM_VALUE')).toThrow('Value for GET_ENUM_VALUE is required.')
  })

  it('honors the separator and does not write to the options of its caller', () => {
    process.env.GET_ENUM_VALUE = 'a;b'
    const options = Object.freeze({ separator: ';', default: Object.freeze(['x']) as string[] })

    expect(Env.getArray('GET_ENUM_VALUE', options)).toEqual(['a', 'b'])
    expect(options).toEqual({ separator: ';', default: ['x'] })
  })

  it('reads again when the caller changed the default after the first call', () => {
    const options = { default: ['a'] }

    expect(Env.getArray('GET_ENUM_VALUE', options)).toEqual(['a'])

    options.default = ['b']
    expect(Env.getArray('GET_ENUM_VALUE', options)).toEqual(['b'])
  })
})
