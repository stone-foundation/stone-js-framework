// Tests of the landing composer: what it writes and what it tells a visitor to install must agree. The code it writes carries
// `@Routing()`, which comes from `@stone-js/router`, so a command that does not install the router leaves the pasted app unable to start.
//   node --test scripts/composer.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { ROOT, catalog } from './lib/content.mjs'
import { importTs } from './lib/ts-module.mjs'

const { compose } = await importTs(path.join(ROOT, 'app/data/landing/core.ts'))
const decorators = (composition) => composition.lines.filter((line) => line.kind === 'decorator').map((line) => line.text)

test('an app that routes installs the router: the decorator it writes needs it', () => {
  for (const adapters of [['node-http'], ['aws-lambda'], ['browser'], ['node-http', 'browser'], ['mobile']]) {
    const composition = compose(adapters, ['validation', 'auth'])
    assert.ok(decorators(composition).includes('@Routing()'), `${adapters} does not write @Routing()`)
    assert.ok(composition.packages.includes('@stone-js/router'), `${adapters} writes @Routing() and does not install @stone-js/router: ${composition.packages}`)
  }
})

test('a command line tool alone does not route, so it does not install the router either', () => {
  const composition = compose(['cli'], [])
  assert.ok(!decorators(composition).includes('@Routing()'))
  assert.ok(!composition.packages.includes('@stone-js/router'))
})

test('nothing is installed when nothing is chosen, and the router is installed once', () => {
  assert.deepEqual(compose([], []).packages, [])
  const composition = compose(['node-http', 'browser'], ['validation'])
  assert.equal(composition.packages.filter((name) => name === '@stone-js/router').length, 1)
})

test('the sentence under the command names the router when the command installs it, and only then', () => {
  const words = catalog('landing-core').composer.count
  assert.match(words.routedAdaptersOnly, /router/)
  assert.match(words.routedWithModules, /router/)
  assert.doesNotMatch(words.adaptersOnly, /router/)
  assert.equal(compose(['node-http'], []).routed, true)
  assert.equal(compose(['cli'], []).routed, false)
})
