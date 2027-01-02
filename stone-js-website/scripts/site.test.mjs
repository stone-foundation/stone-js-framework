// Tests of what the built site serves: the landing page that says the right thing for the release that is out, the robots file, the sponsor
// calls to action that no longer lead to a page that does not exist, the guide to starting with an agent that the install page and the landing
// lead to, and the folder that is deployed holding no server bundle. They build the
// site (`stone build --ssg`) in a temporary copy and read the HTML a visitor receives, so they need the workspace packages built
// (`pnpm run build:ci` at the root), like `pnpm check`.
//   node --test scripts/site.test.mjs
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { ROOT, readJson } from './lib/content.mjs'
import { buildSite, cleanSites } from './lib/site-build.mjs'
import { filesUnder, forbiddenFiles } from './lib/artifact.mjs'
import { loadComponent } from './lib/tsx-modules.mjs'

after(cleanSites)

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;')
const faq = readJson('app/views/landing/i18n/en/landing-faq.json').items[0].a
const chrome = readJson('app/views/chrome/i18n/en/chrome.json').announcement
const sponsors = readJson('app/views/landing/i18n/en/landing-sponsors.json')

// ---- what the landing says depends on the release that is out

const RELEASES = { unfrozen: '0.8.20', frozen: '0.9.0', stable: '1.0.0' }

for (const [state, version] of Object.entries(RELEASES)) {
  test(`built against ${version} the landing page says the API is ${state}, and nothing that belongs to another state`, async () => {
    const html = (await buildSite(version)).html('index.html')
    for (const [other, text] of Object.entries(faq)) {
      assert.equal(html.includes(escape(text)), other === state, `the FAQ answer of "${other}" is ${other === state ? 'missing' : 'there'} at ${version}`)
    }
    const bar = html.includes('class="announcement"')
    if (state === 'unfrozen') {
      assert.equal(bar, false, `an announcement bar is shown at ${version}, before the freeze`)
    } else {
      assert.ok(bar, `no announcement bar at ${version}`)
      assert.ok(html.includes(escape(chrome[state].headline)), `the bar does not say "${chrome[state].headline}" at ${version}`)
      for (const other of Object.keys(chrome).filter((key) => key !== state && typeof chrome[key] === 'object')) {
        assert.ok(!html.includes(escape(chrome[other].headline)), `the bar says "${chrome[other].headline}" at ${version}`)
      }
    }
  })
}

// ---- the sponsor calls to action

test('the sponsor calls to action are two buttons that open a dialog, which is closed, and nothing leads to /sponsor', async () => {
  const site = await buildSite(RELEASES.frozen)
  const html = site.html('index.html')
  const buttons = [...html.matchAll(/<button\b[^>]*aria-haspopup="dialog"[^>]*>([^<]*)<\/button>/g)]
  assert.deepEqual(buttons.map((match) => match[1]), [sponsors.wall.become, sponsors.wall.help])
  for (const [tag] of buttons) assert.match(tag, /aria-expanded="false"/, 'the dialog is announced open')
  assert.doesNotMatch(html, /class="st-modal/, 'the dialog is in the page before anyone asked for it')
  const pages = filesUnder(site.dist).filter((file) => /\.(html|js)$/.test(file) && !file.startsWith('vendor/'))
  const leading = pages.filter((file) => /(?:href|to)=["']?\/sponsor\b|["']\/sponsor(?:#[a-z]*)?["']/.test(fs.readFileSync(path.join(site.dist, file), 'utf8')))
  assert.deepEqual(leading, [], 'a page of the built site still points at /sponsor')
})

test('the dialog says sponsorship is not open, gives the address with a subject, and the ways to help', async () => {
  const dialog = await loadComponent(path.join(ROOT, 'app/components/ui/Dialog.tsx'))
  const contact = await loadComponent(path.join(ROOT, 'app/components/landing/SponsorContact.tsx'))
  try {
    const { dialog: words } = sponsors
    const email = 'sponsoring.stonejs@stone-foundation.org'
    const markup = renderToStaticMarkup(createElement(dialog.module.Dialog, { label: words.title, closeLabel: words.close, onClose: () => {} },
      createElement(contact.module.SponsorContact, {
        title: words.title,
        lead: words.lead,
        sponsor: { title: words.sponsor.title, text: words.sponsor.text, email, mail: { href: `mailto:${email}?subject=${encodeURIComponent(words.mailSubject)}`, label: words.sponsor.mail }, copy: createElement('button', null, words.sponsor.copy) },
        help: { title: words.help.title, ways: Object.entries(words.help.ways).map(([id, way]) => ({ id, ...way, href: `https://example.org/${id}` })) }
      })))
    assert.match(markup, /role="dialog" aria-modal="true" aria-label="Sponsorship is not open online yet"/)
    assert.match(markup, /aria-label="Close"/)
    assert.ok(markup.includes(`<code>${email}</code>`), 'the address is not shown as text to select and copy')
    assert.ok(markup.includes(`href="mailto:${email}?subject=Sponsoring%20Stone.js"`), 'the mail link has no prefilled subject')
    assert.ok(markup.includes(escape(words.lead)))
    for (const [id, way] of Object.entries(words.help.ways)) {
      assert.ok(markup.includes(`href="https://example.org/${id}"`) && markup.includes(escape(way.title)), `the way to help "${id}" is not there`)
    }
    assert.ok(markup.includes('rel="noopener noreferrer"'), 'the links that leave the site have no rel')
  } finally {
    dialog.clean()
    contact.clean()
  }
})

test('the address and the ways to help the page uses are the ones the data holds', () => {
  const data = fs.readFileSync(path.join(ROOT, 'app/data/landing/sponsors.ts'), 'utf8')
  assert.match(data, /SPONSOR_EMAIL = 'sponsoring\.stonejs@stone-foundation\.org'/)
  for (const id of Object.keys(sponsors.dialog.help.ways)) assert.ok(data.includes(`id: '${id}'`), `no destination for the way to help "${id}"`)
})

// ---- what a crawler is offered

test('robots.txt is served at the root, closes nothing to any crawler and says where the map of the documentation is', async () => {
  const site = await buildSite(RELEASES.frozen)
  const served = fs.readFileSync(path.join(site.dist, 'robots.txt'), 'utf8')
  assert.equal(served, fs.readFileSync(path.join(ROOT, 'public/robots.txt'), 'utf8'), 'the file served is not the one in public/')
  const rules = served.split('\n').filter((line) => line.trim() !== '' && !line.startsWith('#'))
  assert.deepEqual(rules, ['User-agent: *', 'Allow: /'], 'robots.txt says something other than "everyone may read everything"')
  assert.ok(served.includes('https://stonejs.dev/llms.txt'), 'robots.txt does not name llms.txt')
})

// ---- the guide to starting with an agent

test('the install page and the landing both lead to the guide to starting with an agent', async () => {
  const site = await buildSite(RELEASES.frozen)
  const link = 'href="/docs/start/with-an-agent"'
  assert.ok(site.html('docs/start/install/index.html').includes(link), 'the install page does not link to the guide')
  assert.ok(site.html('index.html').split(link).length - 1 >= 2, 'the landing must lead to the guide from the agents section and from the assistant door of the finale')
})

test('the guide shows its prompt once the release that provides it is out, and not before', async () => {
  const showing = (await buildSite(RELEASES.frozen)).html('docs/start/with-an-agent/index.html')
  const waiting = (await buildSite(RELEASES.unfrozen)).html('docs/start/with-an-agent/index.html')
  assert.ok(showing.includes('Copy prompt'), `the prompt is not on the guide at ${RELEASES.frozen}`)
  assert.ok(!waiting.includes('Copy prompt'), `the prompt shows on the guide at ${RELEASES.unfrozen}, before the command it names exists`)
  assert.ok(showing.includes('npx stone mcp --init') && waiting.includes('npx stone mcp --init'), 'the guide does not name the command that sets the assistant up')
})

// ---- the folder that is deployed

test('the SSG build leaves the server bundle in its output, and pruning it leaves a site that has none and still has its pages', async () => {
  const site = await buildSite(RELEASES.stable)
  assert.ok(fs.existsSync(path.join(site.dist, 'server.mjs')), 'the build no longer writes server.mjs: this test, and the prune, may be obsolete')
  assert.ok(forbiddenFiles(site.dist).length > 0)
  const pruned = execFileSync(process.execPath, [path.join(ROOT, 'scripts/prune-server-bundle.mjs'), site.dist], { encoding: 'utf8' })
  assert.match(pruned, /removed \d+ file/)
  assert.deepEqual(forbiddenFiles(site.dist), [])
  assert.ok(!fs.existsSync(path.join(site.dist, 'server.mjs')))
  assert.ok(fs.existsSync(path.join(site.dist, 'index.html')) && fs.existsSync(path.join(site.dist, 'docs/start/install/index.html')), 'the pages are gone')
  assert.ok(filesUnder(path.join(site.dist, 'assets')).some((file) => file.endsWith('.js')), 'the scripts of the browser are gone')
  assert.match(execFileSync(process.execPath, [path.join(ROOT, 'scripts/verify-artifact.mjs'), site.dist], { encoding: 'utf8' }), /no server module and no source map/)
})

test('the verification refuses a folder that holds a server module or a source map, and one that is not a built site', () => {
  const dist = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR ?? '/tmp'), 'stone-artifact-'))
  const verify = () => { try { return { status: 0, out: execFileSync(process.execPath, [path.join(ROOT, 'scripts/verify-artifact.mjs'), dist], { encoding: 'utf8', stdio: 'pipe' }) } } catch (error) { return { status: error.status, out: String(error.stderr) } } }
  try {
    assert.equal(verify().status, 1, 'a folder with no index.html is accepted')
    fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html>')
    fs.mkdirSync(path.join(dist, 'assets'))
    fs.writeFileSync(path.join(dist, 'assets/app.js'), '')
    assert.equal(verify().status, 0)
    fs.writeFileSync(path.join(dist, 'assets/app.js.map'), '{}')
    assert.ok(verify().status === 1 && verify().out.includes('assets/app.js.map'), 'a source map is accepted')
    fs.rmSync(path.join(dist, 'assets/app.js.map'))
    fs.writeFileSync(path.join(dist, 'server.mjs'), '')
    assert.ok(verify().status === 1 && verify().out.includes('server.mjs'), 'server.mjs is accepted')
    fs.rmSync(path.join(dist, 'server.mjs'))
    fs.writeFileSync(path.join(dist, 'assets/server-index-abc.mjs'), '')
    assert.ok(verify().status === 1 && verify().out.includes('assets/server-index-abc.mjs'), 'a chunk of the server is accepted')
  } finally {
    fs.rmSync(dist, { recursive: true, force: true })
  }
})
