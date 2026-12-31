// Tests of the Markdown twins and of `llms.txt` / `llms-full.txt`: the renderer on small documents, then the whole build on the
// real content, read back the way an agent would read it.
//   node --test scripts/markdown.test.mjs
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { ROOT, docsPages, blogPosts, catalog, loadDocument, codeReferences, readJson } from './lib/content.mjs'
import { inline, renderBlocks, renderDocument, format } from './lib/markdown.mjs'
import { loadPrompts } from './lib/prompt-twin.mjs'

const SITE = 'https://stonejs.dev'
const labels = { blocks: catalog('blocks'), docs: catalog('docs') }
const words = readJson('llms/en.json').words
const make = (extra = {}) => ({
  site: SITE,
  twinned: (route) => route.startsWith('/docs') || route.startsWith('/blog/'),
  snippets: new Map(),
  labels,
  words,
  level: 1,
  ...extra
})

test('inline markup becomes Markdown, entities are decoded, internal links point at the twin', () => {
  const ctx = make()
  assert.equal(inline('Use <code>&lt;T&gt;</code> and <strong>bold</strong>, <em>soft</em>.', ctx), 'Use `<T>` and **bold**, *soft*.')
  assert.equal(inline('A <code>`tick`</code> inside', ctx), 'A `` `tick` `` inside')
  assert.equal(inline('See <link to="/docs/start/install#run-it">the install page</link>.', ctx), `See [the install page](${SITE}/docs/start/install.md#run-it).`)
  assert.equal(inline('Read <link to="/blog/agent-superpowers">this</link> and <link to="/starters">the starters</link>.', ctx), `Read [this](${SITE}/blog/agent-superpowers.md) and [the starters](${SITE}/starters).`)
  assert.equal(inline('<a href="https://example.org/x" target="_blank">out</a>', ctx), '[out](https://example.org/x)')
  assert.equal(inline('one<br/>two', ctx), 'one  \ntwo')
  assert.equal(inline('a | b<br/>c', ctx, { cell: true }), 'a \\| b<br>c')
  // a table only unescapes `\|`: a backslash of the code stays one, so a code span shows what the author wrote
  assert.equal(inline('<code>\\d+ | x</code>', ctx, { cell: true }), '`\\d+ \\| x`')
})

test('a heading, a list, a table and a callout keep their structure', () => {
  const snippets = new Map([['c1', { code: 'const a = 1' }]])
  const md = renderBlocks([
    { type: 'h2', id: 'a', text: 'First' },
    { type: 'p', text: 'Text with <code>code</code>.' },
    { type: 'list', items: ['one', 'two'] },
    { type: 'list', ordered: true, items: ['x', 'y'] },
    { type: 'h3', id: 'b', text: 'Second' },
    { type: 'table', head: ['A', 'B'], rows: [['1', '2']] },
    { type: 'callout', kind: 'important', body: [{ type: 'p', text: 'careful' }, { type: 'code', snippet: 'c1', lang: 'ts', file: 'a.ts' }] },
    { type: 'callout', title: 'Own title', body: 'plain body' }
  ], make({ snippets }))
  assert.match(md, /^## First\n\nText with `code`\.\n\n- one\n- two\n\n1\. x\n2\. y\n\n### Second\n\n\| A \| B \|\n\| --- \| --- \|\n\| 1 \| 2 \|/)
  assert.match(md, /> \*\*Important\*\*\n>\n> careful\n>\n> ```ts title="a\.ts"\n> const a = 1\n> ```/)
  assert.match(md, /> \*\*Own title\*\*\n>\n> plain body$/)
})

test('a paradigm tab emits both variants, each under a heading one level below the section', () => {
  const snippets = new Map([['d', { code: '@Service()\nclass A {}' }], ['i', { code: 'defineService(A)' }]])
  const md = renderBlocks([
    { type: 'h2', id: 'x', text: 'Section' },
    { type: 'codetabs', decl: 'd', imp: 'i', file: 'A.ts' },
    { type: 'h3', id: 'y', text: 'Sub' },
    { type: 'codetabs', decl: 'd', imp: 'i' }
  ], make({ snippets }))
  assert.match(md, /## Section\n\n### Decorators\n\n```ts title="A\.ts"\n@Service\(\)\nclass A \{\}\n```\n\n### define\*\n\n```js title="A\.ts"\ndefineService\(A\)\n```/)
  assert.match(md, /### Sub\n\n#### Decorators\n\n```ts\n/)
})

test('a code fence is longer than any fence inside the code', () => {
  const md = renderBlocks([{ type: 'code', snippet: 'c', lang: 'text' }], make({ snippets: new Map([['c', { code: '```ts\nx\n```' }]]) }))
  assert.equal(md, '````text\n```ts\nx\n```\n````')
})

test('props, glossary, see also, lifecycle and diagram have a Markdown form', () => {
  const md = renderBlocks([
    { type: 'props', rows: [{ name: 'port', type: 'number', default: '8080', required: true, desc: 'The <code>port</code>.' }, { name: 'mode', type: "'a' | 'b'", desc: 'Pick.' }] },
    { type: 'glossary', terms: [{ term: 'Blueprint', dim: 'Setup', def: 'The manifest.' }] },
    { type: 'seealso', links: [{ title: 'Install', path: '/docs/start/install' }] },
    { type: 'lifecycle', caption: 'Phases', stages: [{ phase: 'boot', title: 'Start', detail: 'Starts.', hooks: ['onStart'] }] },
    { type: 'diagram', caption: 'A flow', nodes: [{ label: 'A', sub: 'first' }, { label: 'B' }], edges: [{ from: 0, to: 1, label: 'then', dir: 'to' }] }
  ], make())
  assert.match(md, /\| Option \| Type \| Default \| Description \|\n\| --- \| --- \| --- \| --- \|\n\| `port` \(Required\) \| `number` \| `8080` \| The `port`\. \|\n\| `mode` \| `'a' \\\| 'b'` \| {2}\| Pick\. \|/)
  assert.match(md, /- \*\*Blueprint\*\* \(Setup dimension\): The manifest\./)
  assert.match(md, new RegExp(`\\*\\*See also\\*\\*\\n\\n- \\[Install\\]\\(${SITE}/docs/start/install\\.md\\)`))
  assert.match(md, /\*Phases\*\n\n1\. \*\*Start\*\* \(boot\): Starts\. Hooks: `onStart`\./)
  assert.match(md, /\*Diagram: A flow\*\n\n- A \(first\) -> B: then/)
})

test('a document has its title, its address and its lead before its blocks, and the level shifts for llms-full', () => {
  const entry = { title: 'Page', lines: ['Canonical URL: x'], lead: 'The <strong>lead</strong>.', blocks: [{ type: 'h2', id: 'a', text: 'Part' }] }
  assert.equal(renderDocument(entry, make({ level: 1 })), '# Page\n\nCanonical URL: x\n\nThe **lead**.\n\n## Part\n')
  assert.equal(renderDocument(entry, make({ level: 2 })), '## Page\n\nCanonical URL: x\n\nThe **lead**.\n\n### Part\n')
})

test('a prompt is written once per style, and nothing is written while it is not allowed', () => {
  const chosen = { kind: 'Prompt', title: 'Start', summary: 'Sum', styles: { declarative: 'Decorators', imperative: 'define*' }, text: { declarative: 'use decorators', imperative: 'use define*' }, note: 'You read it, you copy it.' }
  const md = renderBlocks([{ type: 'h2', id: 'a', text: 'Install' }, { type: 'prompt', slot: 'docs:start/install' }], make({ prompt: () => chosen }))
  assert.match(md, /\*\*Prompt: Start\*\*\n\nSum\n\n### Decorators\n\n```text\nuse decorators\n```\n\n### define\*\n\n```text\nuse define\*\n```\n\nYou read it, you copy it\.$/)
  assert.equal(renderBlocks([{ type: 'prompt', slot: 'docs:later' }], make({ prompt: () => undefined })), '')
})

test('prompts: the release gate and the module placement are the site\'s, applied to the twin', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-twin-'))
  const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), text) }
  put('app/lib/prompts.ts', `
    export const isLive = (p: { since: string }, version: string): boolean => p.since <= version
    export const chooseForSlot = (prompts: any[], slot: string, version: string): any => prompts.find((p) => p.placements.includes(slot) && isLive(p, version))
    export const joinLines = (lines: string[]): string => lines.join('\\n')
    export const fill = (text: string, values: Record<string, string>): string => text.replace(/\\{\\{(\\w+)\\}\\}/g, (w, n) => values[n] ?? w)
    export const placePrompt = (blocks: any[], prompt: any): any[] => [...blocks.slice(0, 1), prompt, ...blocks.slice(1)]
  `)
  put('app/data/ecosystem.ts', "import type { X } from './x'\nexport const ECOSYSTEM = [{ id: 'extensions', modules: [{ id: 'cache', href: '/docs/extensions/cache' }] }]\n")
  put('app/data/prompts.json', JSON.stringify({ moduleTiers: ['extensions'], prompts: [
    { id: 'start', since: '0.8.21', placements: ['docs:start/install'] },
    { id: 'first', since: '0.8.20', placements: ['docs:start/first-domain'] },
    { id: 'add', since: '0.8.20', placements: ['docs:modules'] }
  ] }))
  put('app/views/common/i18n/en/prompts.json', JSON.stringify({
    kind: 'Prompt', style: { declarative: 'Decorators', imperative: 'define*' }, note: 'Note.',
    items: {
      start: { title: 'Start', summary: 'S', lines: ['read {{llms}}'] },
      first: { title: 'First on {{page}}', summary: 'S', declarative: ['decl {{page}}'], imperative: ['imp {{page}}'] },
      add: { title: 'Add {{package}}', summary: 'S', lines: ['install {{package}} ({{module}}) from {{page}}'] }
    }
  }))
  const pages = [{ id: 'start/install', path: '/docs/start/install' }, { id: 'start/first-domain', path: '/docs/start/first-domain' }]
  const before = await loadPrompts({ root, site: SITE, version: '0.8.20', pages })
  const after = await loadPrompts({ root, site: SITE, version: '0.8.21', pages })

  assert.equal(before.resolve({ type: 'prompt', slot: 'docs:start/install' }), undefined, 'a prompt that needs 0.8.21 is hidden on 0.8.20')
  assert.match(after.resolve({ type: 'prompt', slot: 'docs:start/install' }).text.declarative, /^read https:\/\/stonejs\.dev\/llms\.txt$/)
  const first = before.resolve({ type: 'prompt', slot: 'docs:start/first-domain' })
  assert.equal(first.title, `First on ${SITE}/docs/start/first-domain`)
  assert.deepEqual([first.text.declarative, first.text.imperative], [`decl ${SITE}/docs/start/first-domain`, `imp ${SITE}/docs/start/first-domain`])

  const blocks = [{ type: 'h2', id: 'a', text: 'A' }, { type: 'h2', id: 'b', text: 'B' }]
  assert.deepEqual(before.place('/docs/extensions/cache', blocks)[1], { type: 'prompt', slot: 'docs:modules', module: 'cache' }, 'a module page gets the module prompt')
  assert.equal(before.place('/docs/start/install', blocks), blocks, 'any other page is left alone')
  assert.equal(before.resolve({ type: 'prompt', slot: 'docs:modules', module: 'cache' }).text.declarative, `install @stone-js/cache (cache) from ${SITE}/docs/extensions/cache`)
  assert.equal(await loadPrompts({ root: fs.mkdtempSync(path.join(os.tmpdir(), 'stone-twin-none-')), site: SITE, version: '0.8.20', pages }), undefined, 'a site with no prompts has none')
  fs.rmSync(root, { recursive: true, force: true })
})

// ---- the whole build, read back

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-markdown-'))
execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-markdown.mjs'), '--out', out], { stdio: 'pipe' })
const read = (file) => fs.readFileSync(path.join(out, file), 'utf8')
const pages = docsPages()
const posts = blogPosts()
const promptKind = (() => { try { return catalog('prompts').kind } catch { return undefined } })()
const version = /APP_VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'app/version.ts'), 'utf8'))[1]

test('every docs page and every article has a twin at its address followed by .md, with its title and its canonical URL on top', () => {
  for (const page of pages) {
    const md = read(`${page.path}.md`)
    const { document } = loadDocument('docs', page.id)
    assert.ok(md.startsWith(`# ${document.title}\n\nCanonical URL: ${SITE}${page.path}\n`), page.path)
  }
  for (const post of posts) {
    const md = read(`blog/${post.slug}.md`)
    assert.ok(md.startsWith(`# ${catalog('blog').posts[post.slug].title}\n\nCanonical URL: ${SITE}/blog/${post.slug}\n`), post.slug)
  }
})

test('a twin shows every code listing of its page, in the language the page shows it', () => {
  for (const page of pages) {
    const { document, snippets } = loadDocument('docs', page.id)
    const md = read(`${page.path}.md`)
    const opened = md.match(/^(?:> )*`{3,}[A-Za-z]/gm) ?? []
    const refs = codeReferences(document.blocks)
    // A prompt (when the site has them) is written once per style, as a fence of its own.
    const prompts = promptKind === undefined ? 0 : (md.match(new RegExp(`^\\*\\*${promptKind}: `, 'gm')) ?? []).length
    assert.equal(opened.length, refs.length + 2 * prompts, `${page.path}: one fence per listing`)
    for (const ref of refs) {
      const first = snippets.get(ref.snippet).code.split('\n')[0]
      assert.ok(md.includes(first), `${page.path}: listing ${ref.snippet} is in the twin`)
    }
    assert.ok(!md.includes('missing snippet'), page.path)
  }
})

test('a twin has no relative link, no leftover markup, and every link to the site lands on a twin or a known page', () => {
  const known = new Set([...pages.map((p) => p.path), ...posts.map((p) => `/blog/${p.slug}`)])
  for (const file of [...pages.map((p) => `${p.path}.md`), ...posts.map((p) => `blog/${p.slug}.md`)]) {
    const md = read(file)
    assert.ok(!/<\/?(code|strong|em|kbd|link)\b/.test(md.replace(/```[\s\S]*?```/g, '')), `${file}: inline markup left over`)
    assert.ok(!/\u0000/.test(md), file)
    assert.ok(!/[\u2013\u2014]/.test(md), `${file}: a dash`)
    for (const [, target] of md.matchAll(/\]\((https:\/\/stonejs\.dev[^)\s]*)\)/g)) {
      const route = target.slice(SITE.length).split('#')[0]
      if (route.endsWith('.md')) assert.ok(known.has(route.slice(0, -3)), `${file}: ${target} has no twin`)
    }
    assert.ok(!/\]\(\/(?!\/)/.test(md.replace(/```[\s\S]*?```/g, '')), `${file}: a relative link`)
  }
})

test('llms-full.txt names the site and the version, then has every docs page in sidebar order, each with its title and URL', () => {
  const full = read('llms-full.txt')
  assert.ok(full.startsWith('# Stone.js documentation\n'))
  assert.ok(full.includes(`Version: ${version}`))
  let from = 0
  for (const page of pages) {
    const { document } = loadDocument('docs', page.id)
    const at = full.indexOf(`## ${document.title}\n\nURL: ${SITE}${page.path}\n`, from)
    assert.ok(at >= from, `${page.path} is in llms-full.txt, after the page before it`)
    from = at
  }
})

test('llms.txt lists every page and article with its twin, and every listed twin exists', () => {
  const map = read('llms.txt')
  assert.ok(map.startsWith('# Stone.js\n\n> '))
  for (const page of pages) assert.ok(map.includes(`](${SITE}${page.path}.md)`), page.path)
  for (const post of posts) assert.ok(map.includes(`](${SITE}/blog/${post.slug}.md)`), post.slug)
  for (const [, target] of map.matchAll(/\]\((https:\/\/stonejs\.dev[^)\s]*\.md)\)/g)) assert.ok(fs.existsSync(path.join(out, target.slice(SITE.length))), `${target} exists`)
  assert.ok(map.includes(`](${SITE}/llms-full.txt)`))
})

test('the site has no hand-written copy of llms.txt that could lag', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'public/llms.txt')), false)
})

after(() => fs.rmSync(out, { recursive: true, force: true }))

test('format leaves an unknown name alone', () => {
  assert.equal(format('{{a}} and {{b}}', { a: 1 }), '1 and {{b}}')
})
