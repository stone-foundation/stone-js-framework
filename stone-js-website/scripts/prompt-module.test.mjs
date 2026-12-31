// Tests of which module the "add a module" prompt installs on a page that several modules share. The page of an adapter teaches
// the `*-http-adapter` (its first command is `npm i @stone-js/aws-lambda-http-adapter`), so that is what the prompt must install,
// not the generic adapter that comes first in the registry.
//   node --test scripts/prompt-module.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from './lib/content.mjs'
import { importTs } from './lib/ts-module.mjs'

const { ECOSYSTEM } = await importTs(path.join(ROOT, 'app/data/ecosystem.ts'))
const { moduleForPage } = await importTs(path.join(ROOT, 'app/lib/prompts.ts'))
const modules = ECOSYSTEM.flatMap((tier) => tier.modules)

/** The package a documentation page tells to install first. */
const firstInstall = (route) => {
  const id = route.replace('/docs/', '')
  const snippets = fs.readFileSync(path.join(ROOT, 'content/docs/snippets', `${id}.txt`), 'utf8')
  return /^npm i (@stone-js\/[\w-]+)/m.exec(snippets)?.[1]
}

test('on every page that several modules share, the prompt installs the one the page teaches first', () => {
  const shared = [...new Set(modules.map((m) => m.href).filter((href) => href !== undefined))]
    .filter((href) => modules.filter((m) => m.href === href).length > 1 && href.startsWith('/docs/adapters/'))
  assert.ok(shared.length >= 6, `expected the adapter pages that hold several modules, found ${shared}`)
  for (const href of shared) {
    assert.equal(`@stone-js/${moduleForPage(modules, href).id}`, firstInstall(href), `${href}: the prompt and the page install different packages`)
  }
})

test('the HTTP adapters of the cloud functions are the ones the module prompt installs', () => {
  for (const [href, id] of [
    ['/docs/adapters/aws-lambda', 'aws-lambda-http-adapter'],
    ['/docs/adapters/gcp-cloud-functions', 'gcp-cloud-functions-http-adapter'],
    ['/docs/adapters/azure-functions', 'azure-functions-http-adapter'],
    ['/docs/adapters/alibaba-fc', 'alibaba-fc-http-adapter'],
    ['/docs/adapters/tencent-scf', 'tencent-scf-http-adapter']
  ]) assert.equal(moduleForPage(modules, href).id, id, href)
})

test('a page with one module gives that module, and a page of no module gives none', () => {
  assert.equal(moduleForPage(modules, '/docs/extensions/validation').id, 'validation')
  assert.equal(moduleForPage(modules, '/docs/nowhere'), undefined)
})
