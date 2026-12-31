// The line a refusal by a default limit writes in the log ends with an address (`REQUEST_LIMITS_DOCS_URL` in
// `@stone-js/http-core`): this checks that the address leads to this site, to a page of the docs and to a section of
// that page. Without it, renaming the section would send every developer who reads the line to a page that does not
// say what the line promises, and nothing would notice.
//   node --test scripts/request-limits-docs.test.mjs
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ROOT, DEFAULT_LOCALE, docsPages, readJson, siteUrl } from './lib/content.mjs'

const source = fs.readFileSync(path.join(ROOT, '..', 'stone-js-http-core', 'src', 'limits.ts'), 'utf8')
const written = /REQUEST_LIMITS_DOCS_URL = '([^']+)'/.exec(source)?.[1]

test('the package writes the address once, as a constant', () => {
  assert.ok(written, 'REQUEST_LIMITS_DOCS_URL is not written as a string constant in stone-js-http-core/src/limits.ts')
  assert.equal(source.split(written).length - 1, 1, 'the address is written more than once')
})

test('the address is on this site, on a page of the documentation', () => {
  const address = new URL(written)
  assert.equal(address.origin, siteUrl())
  assert.ok(docsPages().some((page) => page.path === address.pathname), `${address.pathname} is not a page of the docs`)
})

test('the address ends with the anchor of a section of that page', () => {
  const address = new URL(written)
  const page = docsPages().find((entry) => entry.path === address.pathname)
  const document = readJson(`content/docs/${DEFAULT_LOCALE}/${page.id}.json`)
  const anchors = document.blocks.filter((block) => block.id !== undefined).map((block) => block.id)
  assert.ok(address.hash.length > 1, 'the address has no anchor')
  assert.ok(anchors.includes(address.hash.slice(1)), `#${address.hash.slice(1)} is not a section of ${page.id} (it has ${anchors.join(', ')})`)
})
