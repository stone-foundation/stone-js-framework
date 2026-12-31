/* eslint-disable @typescript-eslint/no-extraneous-class */

import { describe, it, expect } from 'vitest'
import { Config } from '../src/Config'
import { cloneValue, deepMerge } from '../src/utils'

/**
 * A Config owns what it stores.
 *
 * What goes in is a copy, so a later write into the Config (`set`, `add`, a nested `setPath`) never
 * reaches the object the value came from. That object is often a declaration the Config was built
 * from (the blueprint a decorator wrote on a class, a module-level `defineX` constant), and a
 * declaration must stay what its author wrote, whatever is done with the Config afterwards.
 */
describe('Config owns what it stores', () => {
  describe('set(object)', () => {
    it('does not hand out the first object stored under a key (the write goes to the copy)', () => {
      const declared = { stone: { router: { definitions: [] as unknown[] }, name: 'declared' } }
      const config = Config.create<any>()

      config.set(declared)
      config.add('stone.router.definitions', [{ path: '/' }])
      config.set('stone.name', 'changed at run time')

      expect(declared).toEqual({ stone: { router: { definitions: [] }, name: 'declared' } })
      expect(config.get('stone.router.definitions')).toEqual([{ path: '/' }])
      expect(config.get('stone.name')).toBe('changed at run time')
    })

    it('does not follow later changes of the object it was given', () => {
      const declared = { stone: { name: 'declared', nested: { a: 1 } } }
      const config = Config.create<any>().set(declared)

      declared.stone.name = 'edited after the fact'
      declared.stone.nested.a = 2

      expect(config.get('stone.name')).toBe('declared')
      expect(config.get('stone.nested.a')).toBe(1)
    })

    it('does not share the nested objects that a merge leaves untouched', () => {
      const first = { stone: { router: { definitions: [] as unknown[] }, kernel: { a: 1 } } }
      const config = Config.create<any>().set(first)
      config.set({ stone: { kernel: { b: 2 } } })

      config.add('stone.router.definitions', [{ path: '/' }])

      expect(first.stone.router.definitions).toEqual([])
      expect(config.get('stone.kernel')).toEqual({ a: 1, b: 2 })
    })
  })

  describe('set(key, value)', () => {
    it('stores a copy of a plain object or array', () => {
      const object = { a: { b: 1 } }
      const list = [{ id: 1 }]
      const config = Config.create<any>()

      config.set('object', object).set('list', list)
      config.set('object.a.b', 2)
      config.set('list.0.id', 2)

      expect(object).toEqual({ a: { b: 1 } })
      expect(list).toEqual([{ id: 1 }])
      expect(config.get('object.a.b')).toBe(2)
      expect(config.get('list.0.id')).toBe(2)
    })

    it('also copies through setIf', () => {
      const object = { a: 1 }
      const config = Config.create<any>().setIf('object', object)

      config.set('object.a', 2)

      expect(object).toEqual({ a: 1 })
    })
  })

  describe('add(key, value)', () => {
    it('copies the objects of an added array, so they cannot be reached from the source', () => {
      const route = { path: '/', children: ['/a'] }
      const config = Config.create<any>()

      config.add('definitions', [route])
      route.path = 'edited after the fact'
      config.set('definitions.0.children', ['/b'])

      expect(route).toEqual({ path: 'edited after the fact', children: ['/a'] })
      expect(config.get('definitions')).toEqual([{ path: '/', children: ['/b'] }])
    })

    it('copies an object merged into an existing object', () => {
      const added = { nested: { a: 1 } }
      const config = Config.create<any>({ options: { keep: true } })

      config.add('options', added)
      config.set('options.nested.a', 2)

      expect(added).toEqual({ nested: { a: 1 } })
      expect(config.get('options')).toEqual({ keep: true, nested: { a: 2 } })
    })

    it('keeps the elements it already holds in place (no copy of what it owns)', () => {
      const config = Config.create<any>()
      config.add('definitions', [{ path: '/a' }])
      const [owned] = config.get<any[]>('definitions') as any[]

      config.add('definitions', [{ path: '/b' }])

      expect((config.get('definitions') as any[])[0]).toBe(owned)
    })

    it('stores a copy of a plain object added to a missing key', () => {
      const added = { a: 1 }
      const config = Config.create<any>().add('missing', added)

      config.set('missing.a', 2)

      expect(added).toEqual({ a: 1 })
    })
  })

  describe('create(items) and setItems(items)', () => {
    it('create() takes a copy, nested objects included', () => {
      const items = { stone: { router: { definitions: [] as unknown[] } } }
      const config = Config.create<any>(items)

      config.add('stone.router.definitions', [{ path: '/' }])

      expect(items).toEqual({ stone: { router: { definitions: [] } } })
    })

    it('setItems() takes a copy, nested objects included', () => {
      const items = { stone: { router: { definitions: [] as unknown[] } } }
      const config = Config.create<any>().setItems(items)

      config.add('stone.router.definitions', [{ path: '/' }])

      expect(items).toEqual({ stone: { router: { definitions: [] } } })
    })
  })

  describe('what is not copied', () => {
    it('keeps functions, class instances and special objects by reference, first value or not', () => {
      class Service {}
      const fn = (): number => 1
      const service = new Service()
      const when = new Date('2026-12-23T00:00:00.000Z')
      const map = new Map([['k', 1]])
      const config = Config.create<any>()

      config.set({ stone: { handler: fn, service, when, map } })
      config.set('other', { fn, service })
      config.add('list', [{ fn, service }])

      expect(config.get('stone.handler')).toBe(fn)
      expect(config.get('stone.service')).toBe(service)
      expect(config.get('stone.when')).toBe(when)
      expect(config.get('stone.map')).toBe(map)
      expect(config.get('other.fn')).toBe(fn)
      expect(config.get('other.service')).toBe(service)
      expect(config.get('list.0.service')).toBe(service)
    })

    it('stores a class (a function) as given', () => {
      class Handler {}
      const config = Config.create<any>().set({ stone: { kernel: { eventHandler: { module: Handler, isClass: true } } } })

      expect(config.get('stone.kernel.eventHandler.module')).toBe(Handler)
    })

    it('copes with a cyclic plain object (the copy keeps the cycle)', () => {
      const cyclic: any = { name: 'loop' }
      cyclic.self = cyclic
      const config = Config.create<any>()

      config.set('cyclic', cyclic)

      const stored = config.get<any>('cyclic')
      expect(stored).not.toBe(cyclic)
      expect(stored.name).toBe('loop')
      expect(stored.self).toBe(stored)
    })
  })
})

describe('cloneValue and deepMerge copy what they are given', () => {
  it('cloneValue gives every occurrence of a shared sub-object its own copy', () => {
    const shared = { a: 1 }
    const copy = cloneValue({ x: shared, y: shared })

    expect(copy.x).toEqual({ a: 1 })
    expect(copy.x).not.toBe(shared)
    expect(copy.x).not.toBe(copy.y)
  })

  it('deepMerge copies the objects of the arrays it concatenates', () => {
    const target = [{ id: 1 }]
    const source = [{ id: 2 }]

    const merged = deepMerge(target, source)

    expect(merged).toEqual([{ id: 1 }, { id: 2 }])
    expect(merged[1]).not.toBe(source[0])
  })

  it('deepMerge copies the array elements of a merged key', () => {
    const source = { definitions: [{ path: '/' }] }

    const merged = deepMerge({ definitions: [] as unknown[] }, source)
    ;(merged.definitions[0] as any).path = 'edited'

    expect(source.definitions[0].path).toBe('/')
  })
})
