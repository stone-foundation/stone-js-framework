// Tests of what an assistant or a crawler is offered before it reads a page, that need no build: the guide to starting with an AI agent
// is in the site map, and it names the assistants the command knows. What the built site serves (robots.txt, the links to the guide)
// is in `site.test.mjs`, which builds the site once per release.
//   node --test scripts/discovery.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, docsPages, loadDocument } from './lib/content.mjs'

const GUIDE = '/docs/start/with-an-agent'
const guide = () => loadDocument('docs', 'start/with-an-agent')

test('the guide is a page of the documentation, in the start section, right after the install page', () => {
  const pages = docsPages()
  const at = pages.findIndex((page) => page.path === GUIDE)
  assert.ok(at > 0, 'the guide is not in the site map')
  assert.equal(pages[at].section, 'start-here')
  assert.equal(pages[at - 1].path, '/docs/start/install')
  assert.ok(guide(), 'the site map lists the guide but it has no article')
})

test('the guide names every assistant the command knows, and only those', () => {
  const source = fs.readFileSync(path.join(ROOT, '..', 'stone-js-mcp-dev/src/assistants/declarations.ts'), 'utf8')
  const assistants = /export type AssistantId = ([^\n]+)/.exec(source)[1].split('|').map((id) => id.trim().replaceAll("'", ''))
  assert.ok(assistants.length >= 7, 'the assistants could not be read off stone-js-mcp-dev')
  const named = [...JSON.stringify(guide().document).matchAll(/<code>--([a-z]+)<\/code>/g)].map((match) => match[1])
  assert.deepEqual([...new Set(named)].sort(), [...assistants].sort())
})
