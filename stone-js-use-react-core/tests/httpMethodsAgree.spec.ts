import type { HttpMethod as RouterHttpMethod } from '@stone-js/router'
import type { HttpMethod as HttpCoreHttpMethod } from '@stone-js/http-core'

/** Type-level equality: true only when both types accept exactly the same values. */
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false

/**
 * `HttpMethod` is declared twice, on purpose: `@stone-js/router` loads in a browser and in Node and
 * has no dependency on `@stone-js/http-core`, so it cannot import it. It is one name for one thing
 * (the verbs a route answers), and this is where the two are held to be the same union: this package
 * depends on both. If one gains or loses a verb, the other must, and the compiler says so here.
 */
const agree: Equal<RouterHttpMethod, HttpCoreHttpMethod> = true

describe('HttpMethod, declared by the router and by http-core', () => {
  it('is the same union of verbs in both packages', () => {
    expect(agree).toBe(true)
  })
})
