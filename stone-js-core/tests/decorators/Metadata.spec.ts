import {
  classDecoratorLegacyWrapper,
  methodDecoratorLegacyWrapper,
  propertyDecoratorLegacyWrapper,
  setMetadata,
  hasMetadata,
  getMetadata,
  addMetadata,
  addBlueprint,
  hasBlueprint,
  getBlueprint,
  getAllMetadata,
  removeMetadata,
  MetadataSymbol,
  setClassMetadata,
  setFieldMetadata,
  setMethodMetadata
} from '../../src/decorators/Metadata'
import { SetupError } from '../../src/errors/SetupError'
import { BLUEPRINT_KEY } from '../../src/decorators/constants'
import { StoneBlueprint } from '../../src/options/StoneBlueprint'
import { ClassType, MetadataHolder } from '../../src/declarations'

/* eslint-disable @typescript-eslint/no-extraneous-class */

// Mock Symbol.metadata for testing purposes
vi.hoisted(() => {
  (Symbol as any).metadata = Symbol.for('Symbol.metadata')
})

// Mock Class for testing purposes
const MockClass: ClassType & Partial<MetadataHolder> = class {}

MockClass[MetadataSymbol] = {}

// Mock context
const mockContext = { metadata: {} } as any

// Mock metadata key and value
const metadataKey = 'testKey'
const metadataValue = 'testValue'

// Mock blueprint
const mockBlueprint: StoneBlueprint = { stone: { name: 'testApp' } }

// Tests for metadata functions
describe('Metadata Utilities', () => {
  beforeEach(() => {
    mockContext.metadata = {}
  })

  it('should set metadata on context', () => {
    setMetadata(mockContext, metadataKey, metadataValue)
    expect(mockContext.metadata[metadataKey]).toBe(metadataValue)
  })

  it('should add metadata on context', () => {
    addMetadata(mockContext, metadataKey, metadataValue)
    addMetadata(mockContext, metadataKey, metadataValue)
    expect(mockContext.metadata[metadataKey]).toEqual([metadataValue, metadataValue])
  })

  it('should check if a class has specific metadata', () => {
    MockClass[MetadataSymbol] = { [metadataKey]: metadataValue }
    const result = hasMetadata(MockClass, metadataKey)
    expect(result).toBe(true)
  })

  it('should return metadata value for a given key', () => {
    const result = getMetadata(MockClass, metadataKey)
    const result2 = getMetadata(class {}, metadataKey, 'fallback')
    // @ts-expect-error - Testing legacy decorator as 2023-11 proposal decorator
    const result3 = getMetadata({ [MetadataSymbol]: { [metadataKey]: metadataValue } }, metadataKey)
    expect(result).toBe(metadataValue)
    expect(result2).toBe('fallback')
    expect(result3).toBe(metadataValue)
  })

  it('should return all metadata for a given class', () => {
    const result = getAllMetadata(MockClass, {})
    const result2 = getAllMetadata(class {}, { name: 'fallback' })
    expect(result).toBe(MockClass[MetadataSymbol])
    expect(result2).toEqual({ name: 'fallback' })
  })

  it('should remove specific metadata from a class', () => {
    removeMetadata(MockClass, metadataKey)
    expect(MockClass[MetadataSymbol]?.[metadataKey]).toBeUndefined()
  })

  it('is a no-op when the class has no own metadata symbol', () => {
    expect(() => removeMetadata(class {}, metadataKey)).not.toThrow()
  })

  it('should set class metadata using setClassMetadata', () => {
    const context = { kind: 'class', metadata: {} } as any
    // @ts-expect-error - Testing legacy decorator as 2023-11 proposal decorator
    setClassMetadata(metadataKey, metadataValue)(class {}, context)
    expect(context.metadata).toEqual({ [metadataKey]: metadataValue })
  })

  it('should throw an error when target is not a class', () => {
    const context = { metadata: {} } as any
    // @ts-expect-error - Testing legacy decorator as 2023-11 proposal decorator
    expect(() => setClassMetadata(metadataKey, metadataValue)(class {}, context)).toThrowError(SetupError)
  })

  it('should throw an error when it is not a 2023-11 decorators proposal', () => {
    const context = undefined
    // @ts-expect-error - Testing legacy decorator as 2023-11 proposal decorator
    expect(() => setClassMetadata(metadataKey, metadataValue)(class {}, context)).toThrowError(SetupError)
  })

  it('should set method metadata using setMethodMetadata', () => {
    const context = { kind: 'method', metadata: {} } as any
    // @ts-expect-error - Testing legacy decorator as 2023-11 proposal decorator
    setMethodMetadata(metadataKey, metadataValue)(() => {}, context)
    expect(context.metadata).toEqual({ [metadataKey]: metadataValue })
  })

  it('should throw an error when target is not a method', () => {
    const context = { metadata: {} } as any
    // @ts-expect-error - Testing legacy decorator as 2023-11 proposal decorator
    expect(() => setMethodMetadata(metadataKey, metadataValue)(() => {}, context)).toThrowError(SetupError)
  })

  it('should throw an error when setMethodMetadata gets no 2023-11 decorator context', () => {
    const context = undefined
    // @ts-expect-error - Testing legacy decorator as 2023-11 proposal decorator
    expect(() => setMethodMetadata(metadataKey, metadataValue)(() => {}, context)).toThrowError(SetupError)
  })

  it('should set field metadata using setFieldMetadata', () => {
    const context = { kind: 'field', metadata: {} } as any
    setFieldMetadata(metadataKey, metadataValue)(class {}, context)
    expect(context.metadata).toEqual({ [metadataKey]: metadataValue })
  })

  it('should throw an error when target is not a field', () => {
    const context = { metadata: {} } as any
    expect(() => setFieldMetadata(metadataKey, metadataValue)(class {}, context)).toThrowError(SetupError)
  })

  it('should throw an error when setFieldMetadata gets no 2023-11 decorator context', () => {
    const context = undefined
    // @ts-expect-error - Testing legacy decorator as 2023-11 proposal decorator
    expect(() => setFieldMetadata(metadataKey, metadataValue)(class {}, context)).toThrowError(SetupError)
  })

  it('should add blueprint to a class context', () => {
    MockClass[MetadataSymbol] = { [BLUEPRINT_KEY]: {} }
    addBlueprint(MockClass, mockContext, mockBlueprint)
    expect(mockContext.metadata[BLUEPRINT_KEY]).toEqual(mockBlueprint)
  })

  it('should check if a class has blueprint', () => {
    MockClass[MetadataSymbol] = { [BLUEPRINT_KEY]: mockBlueprint }
    const result = hasBlueprint(MockClass)
    expect(result).toBe(true)
  })

  it('should get blueprint from a class', () => {
    const result = getBlueprint(MockClass)
    const result2 = getBlueprint(class {}, { name: 'Stone.js' } as any)
    expect(result).toEqual(mockBlueprint)
    expect(result2).toEqual({ name: 'Stone.js' })
  })
})

/** The message a wrapper throws when called the way a legacy transformer calls a decorator. */
const thrownBy = (call: () => unknown): string => {
  try {
    call()
  } catch (error) {
    return (error as Error).message
  }

  return ''
}

describe('the message a legacy decorator gets', () => {
  // Measured on a real application: running `vitest` directly on a Stone.js project fails with
  // this exact error, because the project's tsconfig says `experimentalDecorators: true` for
  // TypeScript's checker and the bundler honours it by emitting the legacy form. A class decorator
  // is then called with the class alone; a method decorator with (prototype, name, descriptor) and a
  // field decorator with (prototype, name), where the 2023-11 form passes a context object.
  const message = (): string => thrownBy(() => (classDecoratorLegacyWrapper(() => undefined) as any)(class {}))

  const hint = (): string => message().slice(message().indexOf('Stone.js decorators require'))

  it.each([
    ['class', () => (classDecoratorLegacyWrapper(() => undefined) as any)(class {}, { kind: 'method' })],
    ['method', () => (methodDecoratorLegacyWrapper(() => undefined as any) as any)({}, 'handle', {})],
    ['field', () => (propertyDecoratorLegacyWrapper(() => undefined as any) as any)({}, 'name')]
  ])('is the same, written once, for a %s decorator that arrives in the legacy form', (_kind, call) => {
    // Two of these were written out in full next to the shared text, and the shared text moved on
    // without them: the one a developer actually meets, on a decorated method (`@Hook`, `@Get`), still
    // read as it did before the others were corrected.
    expect(hint()).toContain('decoratorsPlugin()')
    expect(thrownBy(call)).toContain(hint())
  })

  it('names the cause, and the way out that works on every Vite version', () => {
    expect(message()).toMatch(/experimentalDecorators/)
    expect(message()).toMatch(/Vite 8/)
    expect(message()).toMatch(/Oxc/)
    // The plugin is the fix for every version, so it is the first thing named, and it names the entry
    // point to import it from.
    expect(message()).toMatch(/decoratorsPlugin\(\)/)
    expect(message()).toMatch(/@stone-js\/testing\/vitest/)
    expect(message().indexOf('decoratorsPlugin')).toBeLessThan(message().indexOf('tsconfigRaw'))
    expect(message()).toMatch(/troubleshooting/)
  })

  it('keeps the esbuild option for the Vite versions that read it, and says it is for them', () => {
    expect(message()).toMatch(/Vite 6 or 7/)
    expect(message()).toMatch(/tsconfigRaw/)
    expect(message()).toMatch(/useDefineForClassFields: true/)
  })

  it('does not send a developer to the command that just failed', () => {
    // `stone test` is the command whose generated config carries the fix, and it is also the one that
    // fails when the fix is not installed. A message answering "run stone test" to a failure inside
    // `stone test` sends the reader in a circle.
    expect(message()).not.toMatch(/Run the suite with/i)
    expect(message()).toMatch(/`stone test` adds it for you once `@stone-js\/testing` is installed/)
  })
})
