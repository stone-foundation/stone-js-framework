// Tests of how the snippet files are read and marked by the snippet check.
//   node --test scripts/listings.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseSnippets, markCompile } from './lib/content.mjs'

const source = ['=== a ===', 'const a = 1', '=== b.ts ===', 'const b = 2', '=== c-d skip: a fragment ===', '...', ''].join('\n')

test('a listing marked compile is read back as compile, and no other listing changes', () => {
  const listings = parseSnippets(markCompile(source, 'b.ts'))
  assert.deepEqual(listings.get('b.ts').verify, { mode: 'compile' })
  assert.equal(listings.get('b.ts').code, 'const b = 2')
  assert.equal(listings.get('a').verify, undefined)
  assert.deepEqual(listings.get('c-d').verify, { mode: 'skip', reason: 'a fragment' })
})

test('a name is compared as text: a dot is not any character, and a listing the file lacks changes nothing', () => {
  const dotted = ['=== bxts ===', 'x', '=== b.ts ===', 'y', ''].join('\n')
  const listings = parseSnippets(markCompile(dotted, 'b.ts'))
  assert.equal(listings.get('bxts').verify, undefined)
  assert.deepEqual(listings.get('b.ts').verify, { mode: 'compile' })
  assert.equal(markCompile(source, 'missing'), source)
})
