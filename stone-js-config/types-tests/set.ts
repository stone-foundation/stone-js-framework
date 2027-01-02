import { Config } from '@stone-js/config'

/**
 * A value written with `set`, as the documentation writes it: a function, or an object that holds one.
 *
 * Compiled under `strict`, against the built declarations. `set` took `key: ... | Record<string, TValue>`
 * and `value?: TValue`, and a string key is read as an object with an index signature, which gave `TValue`
 * the type `string` before the value had been looked at: a function whose parameters are not annotated
 * (or an object holding one) was then "not assignable to parameter of type 'string'". The way out was a
 * type argument, `set<unknown>(...)`, which a plain JavaScript file cannot write. Only an input changed:
 * every call that compiled before compiles now, type argument included.
 */

const config = Config.create()

// A function value, its parameters annotated or not (a JavaScript file annotates nothing).
config.set('stone.router.extractor', (event: { type: string }) => ({ key: event.type }))
config.set('stone.router.extractor', (event) => ({ key: event.type }))
config.set('stone.i18n.onMissingKey', (key, locale) => `${String(locale)}:${String(key)}`)
config.set('stone.logger.resolver', () => ({ info: (message) => message }))

// An object that holds a function.
config.set('stone.rateLimit', { default: 'memory', limiters: [{ name: 'memory', factory: () => ({ hit: async (key) => ({ allowed: key !== '' }) }) }] })

// The values it always took.
config.set('stone.name', 'tasks')
config.set('stone.port', 3000)
config.set('stone.strict', true)
config.set('stone.list', ['a', 'b'])
config.set(['stone', 'nested', 'key'], { a: 1 })
config.set(Symbol.for('stone.symbol'), 1)
config.set('stone.nothing')

// Several values in one call, by an object: the type of a value is the type of its neighbours.
config.set({ 'stone.a': 1, 'stone.b': 2 })
config.set({ 'stone.a': 'x' }, 'ignored')
config.setIf('stone.name', 'kept')
config.add('stone.list', 'c')

// A type argument still says what the value is.
config.set<string>('stone.name', 'tasks')
config.set<unknown>('stone.resolver', () => 1)
config.set<Array<() => void>>('stone.callbacks', [() => undefined])
// @ts-expect-error the type argument is what the value has to be
config.set<string>('stone.name', 42)

// It still chains.
export const chained: Config = config.set('stone.a', () => 1).set('stone.b', () => 2)
