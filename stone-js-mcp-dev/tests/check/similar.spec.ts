import { didYouMean, editDistance } from '../../src/check/similar'

describe('editDistance', () => {
  it('counts an insertion, a deletion and a substitution as one edit each', () => {
    expect(editDistance('kernel', 'kernal')).toBe(1)
    expect(editDistance('logger', 'loger')).toBe(1)
    expect(editDistance('router', 'routers')).toBe(1)
  })

  it('counts two letters swapped as one edit, because that is one slip of the keyboard', () => {
    expect(editDistance('adapter', 'adpater')).toBe(1)
  })

  it('is zero for the same word, and the length for a word against nothing', () => {
    expect(editDistance('router', 'router')).toBe(0)
    expect(editDistance('', 'router')).toBe(6)
    expect(editDistance('router', '')).toBe(6)
  })
})

describe('didYouMean', () => {
  const known = ['kernel', 'logger', 'router', 'validation', 'rateLimit', 'http', 'id']

  it('names the word one slip away', () => {
    expect(didYouMean('kernal', known)).toBe('kernel')
    expect(didYouMean('loger', known)).toBe('logger')
  })

  it('names a relative of a word: the verb for the noun', () => {
    expect(didYouMean('validate', known)).toBe('validation')
    expect(didYouMean('validated', known)).toBe('validation')
  })

  it('treats a difference of case alone as a slip', () => {
    expect(didYouMean('Router', known)).toBe('router')
    expect(didYouMean('ratelimit', known)).toBe('rateLimit')
  })

  it('picks the nearest when several are close', () => {
    expect(didYouMean('ratelimitss', ['rateLimit', 'rateLimits'])).toBe('rateLimits')
  })

  it('says nothing about a word that is valid', () => {
    expect(didYouMean('router', known)).toBeUndefined()
  })

  it('says nothing about a word that is not close to any: it is somebody\'s own', () => {
    expect(didYouMean('billing', known)).toBeUndefined()
    expect(didYouMean('tenants', known)).toBeUndefined()
  })

  it('allows a short word a missing or an extra letter, and nothing else', () => {
    expect(didYouMean('htp', known)).toBe('http')
    expect(didYouMean('httpp', known)).toBe('http')
    expect(didYouMean('ht', known)).toBeUndefined()
    expect(didYouMean('ip', known)).toBeUndefined()
  })

  it('does not take a different short word for a slip', () => {
    expect(didYouMean('game', ['name'])).toBeUndefined()
    expect(didYouMean('runs', ['guns'])).toBeUndefined()
  })

  it('allows a long word two edits, and a medium word one', () => {
    expect(didYouMean('lifecycleHoks', ['lifecycleHooks'])).toBe('lifecycleHooks')
    expect(didYouMean('lifecyleHoks', ['lifecycleHooks'])).toBe('lifecycleHooks')
    expect(didYouMean('kernol', ['kernel'])).toBe('kernel')
    expect(didYouMean('kornol', ['kernel'])).toBeUndefined()
  })
})
