// Proves that every prompt a visitor can copy into an AI assistant is safe, short, honest and true.
//
// A prompt is text the visitor pastes into a tool that then acts on their machine, so the site answers for it like it answers for
// code. This check reads the prompts' data (app/data/prompts.json), their words (the `prompts` catalog) and the places they sit
// (the docs content, the landing's finale), and fails when:
//   - a prompt is not in the catalog (or the catalog holds one the data does not know), or one a page uses is not declared;
//   - a prompt has more than 8 lines, a dash (em or en), a forbidden pattern (curl, sudo, rm -rf, eval, a pipe into a shell...)
//     or a URL that is not this site, the project's GitHub or npm;
//   - a prompt does not tell the assistant to read the site's llms.txt, to start from a starter or the existing project, to
//     verify with the project's tests and to report what it ran;
//   - a command in it is not one of a closed set, or does not exist: `npm create @stone-js` (the package of that name, its
//     flags and its starter ids), `npm install` of a workspace package, `npm test` (the starters have a test script),
//     `stone <command> [--flag]` (read off the CLI sources of the workspace), and every `@stone-js/*` package it names;
//   - what a prompt `uses` in the data differs from what its text uses;
//   - a prompt would be shown with a release (`since`) that the workspace already is, while something it relies on is missing.
//     A prompt that waits for a later release is only warned about: that is what `since` is for.
// It also runs the site's own functions (app/lib/prompts.ts) against fixtures, so "an unreleased prompt stays hidden until the
// release lands" is proven, not assumed.
//
//   node scripts/check-prompts.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REPO = path.resolve(ROOT, '..')
const MAX_LINES = 8
const MAX_CHARS = 1400
const problems = []
const warnings = []
const fail = (where, message) => { const line = `${where}: ${message}`; if (!problems.includes(line)) problems.push(line) }
const warn = (where, message) => { const line = `${where}: ${message}`; if (!warnings.includes(line)) warnings.push(line) }

const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8')
const readJson = (file) => JSON.parse(read(file))
const walk = (dir, out = []) => {
  if (!fs.existsSync(dir)) return out
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'dist' || e.name.startsWith('.')) continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out); else out.push(p)
  }
  return out
}

// The site's own functions, run as they are (Node strips the types).
const lib = await import(pathToFileURL(path.join(ROOT, 'app/lib/prompts.ts')).href)
const { ECOSYSTEM } = await import(pathToFileURL(path.join(ROOT, 'app/data/ecosystem.ts')).href)

// ---- the facts
const data = readJson('app/data/prompts.json')
const prompts = data.prompts
const moduleTiers = new Set(data.moduleTiers)
const docsTree = readJson('app/data/docs.json')
const docPages = new Map(docsTree.sections.flatMap((s) => s.items).map((p) => [p.id, p]))
const site = /url: '(https?:\/\/[^']+)'/.exec(read('app/config/SiteConfig.ts'))?.[1]
const siteVersion = /APP_VERSION = '([^']+)'/.exec(read('app/version.ts'))?.[1]
if (site === undefined) { console.error('check-prompts: cannot read the site origin from app/config/SiteConfig.ts'); process.exit(1) }
if (siteVersion === undefined) { console.error('check-prompts: cannot read app/version.ts'); process.exit(1) }

/** The packages of the workspace, by name. */
const packages = new Map()
for (const dir of fs.readdirSync(REPO)) {
  if (dir !== 'stone-js' && !dir.startsWith('stone-js-')) continue
  const file = path.join(REPO, dir, 'package.json')
  if (!fs.existsSync(file)) continue
  const json = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (typeof json.name === 'string') packages.set(json.name, { dir, json })
}
const workspaceVersion = packages.get('@stone-js/core')?.json.version
if (workspaceVersion === undefined) { console.error('check-prompts: @stone-js/core is not in the workspace'); process.exit(1) }

/** The `stone` commands the workspace defines, read off the sources: name, alias, and the flags of each. */
const commands = new Map()
for (const dir of packages.values()) {
  for (const file of walk(path.join(REPO, dir.dir, 'src')).filter((f) => f.endsWith('.ts'))) {
    const text = fs.readFileSync(file, 'utf8')
    for (const m of text.matchAll(/:\s*\w*CommandOptions\s*=\s*\{\s*name:\s*'([\w-]+)'(?:,\s*alias:\s*'([\w-]+)')?/g)) {
      const flags = new Set(['help', 'version'])
      for (const o of text.matchAll(/\.option\(\s*'([\w-]+)'\s*,\s*\{([^}]*)\}/g)) {
        flags.add(o[1])
        const alias = /alias:\s*'([\w-]+)'/.exec(o[2])?.[1]
        if (alias !== undefined) flags.add(alias)
      }
      const command = { name: m[1], file: path.relative(REPO, file), flags }
      commands.set(m[1], command)
      if (m[2] !== undefined) commands.set(m[2], command)
    }
  }
}

/** The starters `npm create @stone-js -- --starter <id>` knows. */
const starters = new Set((packages.get('@stone-js/starters')?.json.stone?.starters ?? []).map((s) => s.value))
const createFlags = commands.get('init')?.flags ?? new Set()
const createPackage = packages.get('@stone-js/create')

// ---- the words
const catalogs = {}
for (const file of walk(path.join(ROOT, 'app')).filter((f) => /[\\/]i18n[\\/][^\\/]+[\\/]prompts\.json$/.test(f))) {
  catalogs[path.basename(path.dirname(file))] = { file: path.relative(ROOT, file), json: JSON.parse(fs.readFileSync(file, 'utf8')) }
}
if (catalogs.en === undefined) { console.error('check-prompts: no `prompts` catalog for the default locale'); process.exit(1) }

// ---- the data
const ids = new Set()
const placed = new Map() // slot -> prompts placed there
for (const prompt of prompts) {
  const where = `prompt ${prompt.id}`
  if (ids.has(prompt.id)) fail(where, 'duplicate id')
  ids.add(prompt.id)
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(prompt.id)) fail(where, 'an id is lower-case words joined by dashes (it is a catalog key)')
  if (!/^\d+\.\d+\.\d+$/.test(prompt.since)) fail(where, `since ${prompt.since} is not a version (major.minor.patch)`)
  if (!Array.isArray(prompt.uses) || !Array.isArray(prompt.placements) || prompt.placements.length === 0) fail(where, 'uses and placements are lists, and a prompt sits somewhere')
  for (const slot of prompt.placements ?? []) {
    if (slot === 'landing:finale' || slot === 'docs:modules') { /* known */ } else if (slot.startsWith('docs:')) {
      if (!docPages.has(slot.slice('docs:'.length))) fail(where, `placement ${slot}: no such docs page`)
    } else fail(where, `placement ${slot} is not landing:finale, docs:modules or docs:<page id>`)
    placed.set(slot, [...(placed.get(slot) ?? []), prompt])
  }
}
for (const [slot, list] of placed) {
  const sinces = list.map((p) => p.since)
  if (new Set(sinces).size !== sinces.length) fail(`slot ${slot}`, `two prompts with the same since: which one is newer is undecidable (${list.map((p) => p.id).join(', ')})`)
}

// ---- where a docs slot lives: the pages that carry a prompt block, and the module pages
/** The module pages the module prompt is made for, from the registry. */
const modulePages = ECOSYSTEM.filter((tier) => moduleTiers.has(tier.id)).flatMap((tier) => tier.modules.map((m) => ({ ...m, tier: tier.id })))
for (const m of modulePages) {
  const where = `module ${m.id}`
  if (m.href === undefined) { warn(where, 'has no docs page, so no module prompt'); continue }
  const page = [...docPages.values()].find((p) => p.path === m.href)
  if (page === undefined) fail(where, `${m.href} is not a docs page`)
  if (!packages.has(`@stone-js/${m.id}`)) fail(where, `@stone-js/${m.id} is not a package of the workspace`)
}
const withHref = modulePages.filter((m) => m.href !== undefined && packages.has(`@stone-js/${m.id}`))

const blocksFound = [] // { page, slot, module }
for (const file of walk(path.join(ROOT, 'content/docs')).filter((f) => f.endsWith('.json'))) {
  const rel = path.relative(path.join(ROOT, 'content/docs'), file)
  const locale = rel.split(path.sep)[0]
  const id = rel.slice(locale.length + 1).replace(/\.json$/, '')
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'))
  const visit = (blocks) => (blocks ?? []).forEach((b) => {
    if (b?.type === 'prompt') blocksFound.push({ where: `content/docs/${locale}/${id}`, locale, id, slot: b.slot, module: b.module })
    for (const key of ['body', 'principle', 'incarnation']) if (Array.isArray(b?.[key])) visit(b[key])
  })
  visit(doc.blocks)
}
const byPage = new Map()
for (const b of blocksFound) {
  if (typeof b.slot !== 'string' || !b.slot.startsWith('docs:')) { fail(b.where, `prompt block slot ${b.slot} is not a docs: slot`); continue }
  if (!placed.has(b.slot)) fail(b.where, `prompt block for ${b.slot}: no prompt declares that placement`)
  if (b.slot === 'docs:modules') {
    // authored by hand only when a page needs it somewhere else than the default: the module must be this page's
    const m = withHref.find((x) => x.id === b.module)
    if (m === undefined || docPages.get(b.id)?.path !== m.href) fail(b.where, `prompt block for docs:modules names module ${b.module}, which is not this page's module`)
  } else {
    if (b.slot !== `docs:${b.id}`) fail(b.where, `prompt block for ${b.slot} sits in the page ${b.id}`)
    if (b.module !== undefined) fail(b.where, 'only a docs:modules block names a module')
    if (b.locale === 'en') byPage.set(b.id, (byPage.get(b.id) ?? 0) + 1)
  }
}
for (const [slot] of placed) {
  if (slot.startsWith('docs:') && slot !== 'docs:modules') {
    const id = slot.slice('docs:'.length)
    if (!byPage.has(id)) fail(`slot ${slot}`, `declared, but content/docs/en/${id}.json has no prompt block for it`)
    else if (byPage.get(id) > 1) fail(`slot ${slot}`, 'the page carries more than one prompt block')
  }
}
if (placed.has('landing:finale') && !read('app/views/landing/FinaleView.tsx').includes("'landing:finale'")) fail('slot landing:finale', 'declared, but FinaleView does not ask for it')

// ---- the words, prompt by prompt
const URL_ALLOWED = [site + '/', 'https://github.com/stone-foundation/', 'https://www.npmjs.com/package/@stone-js/', 'https://npmjs.com/package/@stone-js/']
const FORBIDDEN = [
  [/\bcurl\b/i, 'curl'], [/\bwget\b/i, 'wget'], [/\|\s*(?:ba|z|da)?sh\b/i, 'a pipe into a shell'], [/\bsudo\b/i, 'sudo'],
  [/\brm\s+-\w*[rf]\w*/i, 'rm -rf'], [/\beval\b/i, 'eval'], [/\bchmod\b/i, 'chmod'], [/\b(?:ba|z)?sh\s+-c\b/i, 'sh -c'],
  [/\bbase64\b/i, 'base64'], [/<script/i, 'a script tag'], [/\bnpx\s+-y\b/i, 'npx -y'], [/\bgit\s+(?:push|reset|clean)\b/i, 'a destructive git command'],
  [/--no-verify\b/, '--no-verify']
]
const COMMAND_HEADS = /^(?:npm|npx|pnpm|yarn|bun|node|stone|curl|wget|sh|bash|zsh|sudo|git|rm|cd|chmod|python3?)\b/

/** The options of a `stone` command that the workspace does not have yet, for the prompts that wait for the release that adds them. */
const pending = new Map()

/** What a prompt text uses, found by reading it: commands in backticks, packages anywhere. */
function readCommands (where, line, expanded, due) {
  const uses = new Set()
  const missing = (message, command, flag) => {
    if (due) return fail(where, message)
    if (flag === undefined) return warn(where, `${message} (pending: ${expanded.prompt.since} is later than the workspace ${workspaceVersion})`)
    const key = `${expanded.prompt.id} (needs ${expanded.prompt.since}, the workspace is ${workspaceVersion}): \`stone ${command.name}\` options not in ${command.file} yet`
    pending.set(key, new Set([...(pending.get(key) ?? []), flag]))
  }
  let sub
  for (const [, span] of line.matchAll(/`([^`]+)`/g)) {
    const tokens = span.trim().split(/\s+/)
    if (tokens[0] === 'npx' && tokens[1] === 'stone') tokens.shift()
    if (/^--?[\w-]+$/.test(span.trim()) && sub !== undefined) {
      // a flag named on its own belongs to the `stone` command of the line
      if (!sub.flags.has(span.trim().replace(/^-+/, ''))) missing(`flag ${span.trim()}: \`stone ${sub.name}\` has no such option (${sub.file})`, sub, span.trim())
      continue
    }
    if (!COMMAND_HEADS.test(tokens[0])) continue
    const head = tokens[0]
    if (head === 'npm' && tokens[1] === 'create' && /^@stone-js(?:@[\w.-]+)?$/.test(tokens[2] ?? '')) {
      uses.add('npm create @stone-js')
      if (createPackage === undefined || createPackage.json.bin === undefined) fail(where, '`npm create @stone-js` needs the package @stone-js/create with a bin, and the workspace has none')
      const rest = tokens.slice(3)
      const dash = rest.indexOf('--')
      if (rest.slice(0, dash === -1 ? rest.length : dash).some((t) => t.startsWith('-'))) fail(where, `${span}: flags of the scaffolder go after \`--\``)
      const flags = dash === -1 ? [] : rest.slice(dash + 1)
      for (let i = 0; i < flags.length; i++) {
        const flag = flags[i]
        if (!flag.startsWith('-')) fail(where, `${span}: unexpected ${flag}`)
        else if (!createFlags.has(flag.replace(/^-+/, ''))) fail(where, `${span}: \`stone init\` has no option ${flag}`)
        else if (flag === '--starter') {
          const id = flags[++i]
          if (!starters.has(id)) fail(where, `${span}: ${id} is not a starter of @stone-js/starters`)
        }
      }
    } else if (head === 'npm' && tokens[1] === 'install') {
      const pkgs = tokens.slice(2).filter((t) => !t.startsWith('-'))
      const flags = tokens.slice(2).filter((t) => t.startsWith('-'))
      for (const flag of flags) if (!['-D', '--save-dev'].includes(flag)) fail(where, `${span}: only -D is allowed`)
      if (pkgs.length === 0) fail(where, `${span}: installs nothing`)
      for (const name of pkgs) {
        if (/^@stone-js\/[\w-]+$/.test(name)) uses.add(name)
        else fail(where, `${span}: ${name} is not a @stone-js package`)
      }
    } else if (head === 'npm' && tokens.length === 2 && tokens[1] === 'test') {
      uses.add('npm test')
    } else if (head === 'stone') {
      const command = commands.get(tokens[1] ?? '')
      if (command === undefined) { missing(`${span}: \`stone ${tokens[1]}\` is not a command defined in the workspace`); continue }
      uses.add(`stone ${command.name}`)
      sub = command
      for (const token of tokens.slice(2).filter((t) => t.startsWith('-'))) if (!command.flags.has(token.replace(/^-+/, ''))) missing(`${span}: \`stone ${command.name}\` has no option ${token} (${command.file})`, command, token)
    } else {
      fail(where, `${span}: not a command a prompt may ask for (allowed: npm create @stone-js, npm install -D @stone-js/<package>, npm test, stone <command>)`)
    }
  }
  for (const [name] of line.matchAll(/@stone-js\/[\w-]+/g)) uses.add(name)
  return uses
}

const REQUIRED = [
  [/\{\{llms\}\}/, 'tell the assistant to read the site llms.txt ({{llms}})'],
  [/\bstarters?\b|\bexisting project\b/i, 'start from a starter or the existing project'],
  [/`(?:npm|stone) test`/, 'verify with the project tests (`npm test`)'],
  [/\breport\b/i, 'tell the assistant to report what it ran']
]

const variantsOf = (item) => {
  if (Array.isArray(item.lines)) return [['lines', item.lines]]
  return [['declarative', item.declarative], ['imperative', item.imperative]]
}

let checkedTexts = 0
for (const [locale, { file, json }] of Object.entries(catalogs)) {
  const items = json.items ?? {}
  for (const id of Object.keys(items)) if (!ids.has(id)) fail(file, `items.${id} is a prompt the data does not declare (app/data/prompts.json)`)
  for (const prompt of prompts) {
    const where = `${file} items.${prompt.id}`
    const item = items[prompt.id]
    if (item === undefined) { fail(where, 'no words for this prompt'); continue }
    for (const key of ['title', 'summary']) if (typeof item[key] !== 'string' || item[key] === '') fail(where, `${key} missing`)
    if (!Array.isArray(item.lines) && !(Array.isArray(item.declarative) && Array.isArray(item.imperative))) { fail(where, 'lines, or both declarative and imperative, as lists of lines'); continue }
    if (Array.isArray(item.lines) && (item.declarative !== undefined || item.imperative !== undefined)) fail(where, 'lines and declarative/imperative are exclusive')

    // the values a prompt is filled with in each of its slots
    const slots = prompt.placements.flatMap((slot) => {
      const llms = `${site}/llms.txt`
      if (slot === 'docs:modules') return withHref.map((m) => ({ slot: `${slot} (${m.id})`, values: { llms, page: `${site}${m.href}`, package: `@stone-js/${m.id}`, module: m.id }, module: m }))
      const page = slot.startsWith('docs:') ? docPages.get(slot.slice('docs:'.length)) : undefined
      return [{ slot, values: { llms, page: page === undefined ? undefined : `${site}${page.path}` } }]
    })
    const due = lib.compareVersions(prompt.since, workspaceVersion) <= 0
    const used = new Set()
    for (const [style, lines] of variantsOf(item)) {
      const w = `${where}.${style}`
      if (!Array.isArray(lines) || lines.length === 0) { fail(w, 'no lines'); continue }
      if (lines.length > MAX_LINES) fail(w, `${lines.length} lines, at most ${MAX_LINES}`)
      lines.forEach((line, i) => { if (typeof line !== 'string' || line.trim() === '' || line.includes('\n')) fail(w, `line ${i + 1} is empty or holds a line break (one line is one array item)`) })
      const raw = lib.joinLines(lines.map(String))
      if (raw.length > MAX_CHARS) fail(w, `${raw.length} characters, at most ${MAX_CHARS}: a prompt is short`)
      for (const [check, wish] of REQUIRED) if (!check.test(raw)) fail(w, `does not ${wish}`)
      for (const text of [raw, item.title, item.summary]) if (/[\u2013\u2014]/.test(text)) fail(w, 'em dash or en dash')
      for (const [name] of raw.matchAll(/\{\{(\w+)\}\}/g)) if (!['llms', 'page', 'package', 'module'].includes(name.slice(2, -2))) fail(w, `unknown placeholder ${name}`)

      for (const s of slots) {
        const text = lib.fill(raw, s.values)
        checkedTexts++
        const left = /\{\{\w+\}\}/.exec(text)
        if (left !== null) fail(w, `${left[0]} has no value in the slot ${s.slot}`)
        for (const [pattern, name] of FORBIDDEN) if (pattern.test(text)) fail(w, `forbidden: ${name}`)
        for (const [raw] of text.matchAll(/https?:\/\/[^\s`)"'<>]+/g)) {
          const url = raw.replace(/[.,;:!?]+$/, '')
          if (!URL_ALLOWED.some((prefix) => url.startsWith(prefix))) fail(w, `URL ${url} is not this site, the project's GitHub or npm`)
          else if (url.startsWith(site + '/')) {
            const target = url.slice(site.length)
            if (target !== '/llms.txt' && ![...docPages.values()].some((p) => p.path === target)) fail(w, `URL ${url} is not a page of the site`)
          }
        }
        for (const [id] of text.matchAll(/\b(?:basic|standard|full)-[a-z-]+-(?:declarative|imperative)\b/g)) if (!starters.has(id)) fail(w, `${id} is not a starter of @stone-js/starters`)
        for (const line of text.split('\n')) {
          for (const u of readCommands(w, line, { prompt }, due)) used.add(s.module !== undefined && u === s.values.package ? '@stone-js/<module>' : u)
        }
        for (const [name] of text.matchAll(/@stone-js\/[\w-]+/g)) if (!packages.has(name)) fail(w, `${name} is not a package of the workspace`)
      }
    }
    const declared = new Set(prompt.uses)
    for (const u of used) if (!declared.has(u)) fail(where, `the text uses ${u}, which \`uses\` in the data does not list`)
    for (const u of declared) if (!used.has(u)) fail(where, `\`uses\` lists ${u}, which the text never uses`)
  }
}

// ---- the site's own functions, against fixtures
const P = (id, since, ...placements) => ({ id, since, uses: [], placements })
const assert = (what, ok) => { if (!ok) fail('app/lib/prompts.ts', `behaviour: ${what}`) }
assert('a prompt that needs a later release is not live', lib.isLive(P('a', '0.8.21', 'x'), '0.8.20') === false)
assert('a prompt is live from the release that provides it', lib.isLive(P('a', '0.8.21', 'x'), '0.8.21') === true && lib.isLive(P('a', '0.8.21', 'x'), '0.9.0') === true)
assert('a version nobody can read hides the prompt', lib.isLive(P('a', '0.8.20', 'x'), 'latest') === false)
assert('versions compare as numbers, not as text', lib.compareVersions('0.8.9', '0.8.20') < 0 && lib.compareVersions('0.10.0', '0.9.0') > 0)
const set = [P('old', '0.8.20', 'slot'), P('new', '0.8.21', 'slot', 'other'), P('later', '0.9.0', 'slot')]
assert('nothing shows before the first release', lib.chooseForSlot(set, 'slot', '0.8.19') === undefined)
assert('the prompt that is out shows, the one that waits does not', lib.chooseForSlot(set, 'slot', '0.8.20')?.id === 'old')
assert('the newer prompt replaces the older one when its release lands', lib.chooseForSlot(set, 'slot', '0.8.21')?.id === 'new' && lib.chooseForSlot(set, 'slot', '0.9.0')?.id === 'later')
assert('a prompt shows only where it is placed', lib.chooseForSlot(set, 'elsewhere', '0.9.0') === undefined && lib.chooseForSlot(set, 'other', '0.9.0')?.id === 'new')
assert('a value fills its blank and a missing one stays visible', lib.fill('Read {{llms}} and {{page}}', { llms: 'U' }) === 'Read U and {{page}}')
const h = (n) => ({ type: 'h2', id: n, text: n }); const p = { type: 'p', text: 't' }; const mark = { type: 'prompt', slot: 'docs:modules', module: 'x' }
assert('the module prompt goes after the first section', JSON.stringify(lib.placePrompt([h('a'), p, h('b'), p], mark)) === JSON.stringify([h('a'), p, mark, h('b'), p]))
assert('with one section it goes at the end', JSON.stringify(lib.placePrompt([h('a'), p], mark)) === JSON.stringify([h('a'), p, mark]))
assert('a page that has its own prompt is left alone', lib.placePrompt([h('a'), mark, h('b')], { ...mark, module: 'y' }).length === 3)
assert('placing a prompt does not change the article it is given', (() => { const blocks = [h('a'), p, h('b')]; lib.placePrompt(blocks, mark); return blocks.length === 3 })())

// ---- what is shown today
const today = [...placed.keys()].sort().map((slot) => {
  const shown = lib.chooseForSlot(prompts, slot, siteVersion)
  const waiting = placed.get(slot).filter((x) => !lib.isLive(x, siteVersion)).map((x) => `${x.id} (needs ${x.since})`)
  return `  ${slot.padEnd(26)} ${shown === undefined ? 'hidden' : shown.id}${waiting.length > 0 ? `, waiting: ${waiting.join(', ')}` : ''}`
})

for (const [key, flags] of pending) warn('pending', `${key}: ${[...flags].sort().join(' ')}`)
if (warnings.length > 0) console.warn(`check-prompts: ${warnings.length} pending (a prompt waits for a release that is not the workspace's yet: it stays hidden until then)\n` + warnings.map((w) => `  ${w}`).join('\n'))
if (problems.length > 0) {
  console.error(`check-prompts: ${problems.length} problem(s)\n` + problems.slice(0, 60).map((p) => `  ${p}`).join('\n') + (problems.length > 60 ? `\n  ... ${problems.length - 60} more` : ''))
  process.exit(1)
}
console.log(`check-prompts: ${prompts.length} prompt(s), ${checkedTexts} text(s) checked in ${Object.keys(catalogs).length} locale(s), ${withHref.length} module page(s); site is ${siteVersion}, workspace ${workspaceVersion}`)
console.log(today.join('\n'))
