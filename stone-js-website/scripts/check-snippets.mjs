// Checks the code the documentation teaches, because a reader repeats what it reads and an agent repeats it faithfully:
// a sample that does not compile teaches a wrong API.
//
// Every JavaScript or TypeScript listing of `content/docs` and `content/blog` carries a mark on the line that opens it in
// `content/<kind>/snippets/<id>.txt`:
//
//   === c07 compile ===                          the listing is type-checked, here, against the built packages
//   === c08 skip: a fragment, `...` stands for the body ===   shown as is, and the reason says why it cannot be checked
//
// Shell, JSON, YAML and text listings are not code of the framework and need no mark. An unmarked script listing FAILS the check:
// the author has to decide, and say why when the answer is "not verifiable".
//
// A `compile` listing is written to its own file in a temporary project (a module, so its imports are what the reader sees),
// next to a tsconfig that matches what the starters ask of a project (strict, ESM, bundler resolution, JSX). The project's
// `node_modules/@stone-js/*` are links to the workspace packages, so the build under test is what the sample is checked against:
// build the packages first (`pnpm run build:ci` at the root). TypeScript listings are compiled strictly; the imperative
// (`define*`) variant of a paradigm tab is plain JavaScript, so it is checked as JavaScript (`checkJs`), where an untyped
// parameter is not an error but a name that does not exist, a wrong argument or a missing export still is.
//
// usage: node scripts/check-snippets.mjs [--only <kind/id>] [--keep] [--assume compile] [--mark-passing] [--limit <n>]
//   --only <kind/id>   check one document (`docs/start/install`, `blog/agent-superpowers`), or every document under a folder
//                      (`docs/routing/`); several, separated by commas
//   --mark-passing     write `compile` on every unmarked listing that type-checks (what to run after writing a new sample)
//   --keep             keep the temporary project and print where it is (to run `tsc -p` on it by hand)
//   --limit <n>        show n problems instead of 80
//   --assume compile   treat an unmarked listing as `compile` (to survey a page before marking it)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import ts from 'typescript'
import { ROOT, DEFAULT_LOCALE, docsPages, blogPosts, loadDocument, codeReferences, isScript } from './lib/content.mjs'

const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const ONLY = option('--only')?.split(',')
const KEEP = flag('--keep')
const ASSUME = option('--assume')
const MARK_PASSING = flag('--mark-passing')
const LIMIT = Number(option('--limit') ?? 80)
const REPO = path.resolve(ROOT, '..')
const problems = []
const fail = (where, message) => problems.push(`${where}: ${message}`)

// ---- 1. what is shown, and what each listing says about itself

/** Every script listing of the documents, once each: `{ key, kind, id, name, lang, file, role, code, verify }`. */
const listings = []
const documents = [
  ...docsPages().map((page) => ({ kind: 'docs', id: page.id })),
  ...blogPosts().map((post) => ({ kind: 'blog', id: post.slug }))
].filter(({ kind, id }) => ONLY === undefined || ONLY.some((o) => o === `${kind}/${id}` || (o.endsWith('/') && `${kind}/${id}`.startsWith(o))))

for (const { kind, id } of documents) {
  const loaded = loadDocument(kind, id, DEFAULT_LOCALE)
  if (loaded === undefined) continue // check-content reports an article that is missing
  const seen = new Set()
  for (const ref of codeReferences(loaded.document.blocks ?? [])) {
    const where = `content/${kind}/snippets/${id}.txt ${ref.snippet}`
    const listing = loaded.snippets.get(ref.snippet)
    if (listing === undefined) continue // check-content reports a listing that is missing
    if (!isScript(ref.lang)) {
      if (listing.verify !== undefined) fail(where, `carries a mark but is a ${ref.lang} listing, which is not checked (remove the mark)`)
      continue
    }
    if (seen.has(ref.snippet)) continue
    seen.add(ref.snippet)
    let verify = listing.verify
    if (verify === undefined && (ASSUME === 'compile' || MARK_PASSING)) verify = { mode: 'compile', assumed: true }
    if (verify === undefined) { fail(where, 'is a script listing with no mark (`=== name compile ===` or `=== name skip: reason ===`)'); continue }
    if (verify.mode === 'skip' && verify.reason.trim().length < 8) { fail(where, 'skip needs a reason that says why the listing cannot be checked'); continue }
    listings.push({ key: `${kind}/${id}#${ref.snippet}`, kind, id, name: ref.snippet, lang: ref.lang ?? 'ts', file: ref.file, role: ref.role, code: listing.code, verify })
  }
}

const skipped = listings.filter((l) => l.verify.mode === 'skip')
const toCompile = listings.filter((l) => l.verify.mode === 'compile')

// ---- 2. the temporary project

/** A listing is JavaScript when it says so, or when it is the `define*` variant of a paradigm tab (the imperative paradigm is shown in plain JavaScript). */
const extensionOf = (l) => {
  if (l.lang === 'tsx' || l.lang === 'jsx') return l.lang === 'tsx' && l.role !== 'imp' ? 'tsx' : 'jsx'
  if (['js', 'javascript', 'mjs', 'cjs'].includes(l.lang)) return 'js'
  return l.role === 'imp' ? 'js' : 'ts'
}
const slugOf = (text) => text.replace(/[^\w.-]+/g, '__')

/**
 * Where a listing is written in the project. A page that shows several files (`TaskService.ts`, then `TaskController.ts` that
 * imports it) is checked as the project it describes: a listing goes where the name its block gives it says, so a relative import
 * resolves to the sibling listing it points at, exactly as it would in the reader's project. The two paradigms are two projects
 * (`decl`, `imp`), since a page shows each file twice. A listing with no usable file name is written under its own name.
 */
function placeAll (items) {
  const taken = new Set()
  const place = new Map()
  for (const item of items) {
    const ext = extensionOf(item)
    const lane = item.role === 'imp' ? 'imp' : 'decl'
    const named = typeof item.file === 'string' && /^[\w@.\-/]+\.(?:[mc]?[jt]sx?)$/.test(item.file) && !item.file.split('/').includes('..') && !item.file.startsWith('/')
    let rel = named ? item.file.replace(/\.[mc]?[jt]sx?$/, `.${ext}`) : `${slugOf(item.name)}.${ext}`
    let full = path.join('snippets', item.kind, slugOf(item.id), lane, rel)
    if (taken.has(full)) full = path.join('snippets', item.kind, slugOf(item.id), lane, `${slugOf(item.name)}.${ext}`)
    taken.add(full)
    place.set(item, full)
  }
  return place
}

/** The published packages of the workspace by name, each with the directory that holds its `dist`. */
function workspacePackages () {
  const packages = new Map()
  for (const entry of fs.readdirSync(REPO, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith('stone-js-')) continue
    const manifest = path.join(REPO, entry.name, 'package.json')
    if (!fs.existsSync(manifest)) continue
    const { name, private: isPrivate } = JSON.parse(fs.readFileSync(manifest, 'utf8'))
    if (isPrivate !== true && typeof name === 'string') packages.set(name, path.join(REPO, entry.name))
  }
  return packages
}

/** Where a third-party package can be found: the website's own dependencies first, then those of any workspace package. */
function locate (name, packages) {
  const from = [ROOT, ...packages.values()]
  for (const dir of from) {
    try { return path.dirname(createRequire(path.join(dir, 'package.json')).resolve(`${name}/package.json`)) } catch { /* try the next */ }
    const direct = path.join(dir, 'node_modules', name)
    if (fs.existsSync(direct)) return fs.realpathSync(direct)
  }
  return undefined
}

const link = (project, name, target) => {
  const at = path.join(project, 'node_modules', name)
  fs.mkdirSync(path.dirname(at), { recursive: true })
  if (!fs.existsSync(at)) fs.symlinkSync(target, at, 'dir')
}

const compilerOptions = {
  target: 'ES2022',
  module: 'ESNext',
  moduleResolution: 'bundler',
  lib: ['ES2023', 'DOM', 'DOM.Iterable', 'ESNext.Decorators'],
  moduleDetection: 'force',
  jsx: 'react-jsx',
  strict: true,
  skipLibCheck: true,
  esModuleInterop: true,
  resolveJsonModule: true,
  noEmit: true,
  // What the starters' tsconfig says: TypeScript only types the decorators, Babel runs them as TC39 2023-11 (see the install page).
  experimentalDecorators: true,
  types: ['node']
}

/** Write the project and return what tsc has to be run on: one program for TypeScript, one for JavaScript. */
function writeProject (project, items) {
  const packages = workspacePackages()
  for (const [name, dir] of packages) link(project, name, dir)
  const wanted = new Set(['@types/node', 'react', 'react-dom', '@types/react', '@types/react-dom'])
  const files = new Map()
  const placed = placeAll(items)
  for (const item of items) {
    const file = placed.get(item)
    fs.mkdirSync(path.join(project, path.dirname(file)), { recursive: true })
    fs.writeFileSync(path.join(project, file), `${item.code}\n`)
    files.set(file, item)
    for (const m of item.code.matchAll(/(?:from|import)\s*\(?\s*'([^'./][^']*)'/g)) {
      const parts = m[1].split('/')
      const pkg = m[1].startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
      if (!pkg.startsWith('@stone-js/')) { wanted.add(pkg); if (!pkg.startsWith('@types/')) wanted.add(`@types/${pkg.replace(/^@/, '').replace('/', '__')}`) }
    }
  }
  for (const name of wanted) {
    const dir = locate(name, packages)
    if (dir !== undefined) link(project, name, dir)
  }
  const write = (name, extra, include) => fs.writeFileSync(path.join(project, name), JSON.stringify({ compilerOptions: { ...compilerOptions, ...extra }, include }, null, 2))
  write('tsconfig.json', {}, ['snippets/**/*.ts', 'snippets/**/*.tsx'])
  write('tsconfig.js.json', { allowJs: true, checkJs: true, noImplicitAny: false }, ['snippets/**/*.js', 'snippets/**/*.jsx'])
  return files
}

/**
 * Type-check one program of the project, as `tsc --noEmit -p <config>` would, and read its diagnostics: `{ file, line, code, message }`.
 * The compiler API is used rather than the command because `tsc` stops at the syntax errors when there are any, and one listing
 * with a stray `...` would then hide what is wrong with every other one.
 */
function typecheck (project, config) {
  const real = fs.realpathSync(project)
  const host = { ...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, ' ')) } }
  const parsed = ts.getParsedCommandLineOfConfigFile(path.join(real, config), {}, host)
  const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options })
  const diagnostics = []
  for (const source of program.getSourceFiles()) {
    if (!source.fileName.startsWith(path.join(real, 'snippets'))) continue
    for (const d of [...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source)]) {
      const { line } = source.getLineAndCharacterOfPosition(d.start ?? 0)
      diagnostics.push({ file: path.relative(real, source.fileName), line: line + 1, code: `TS${d.code}`, message: ts.flattenDiagnosticMessageText(d.messageText, ' ') })
    }
  }
  return diagnostics
}

// ---- 3. run

const failures = new Map() // key -> diagnostics
let project
if (toCompile.length > 0) {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-snippets-'))
  const files = writeProject(project, toCompile)
  const started = Date.now()
  const hasJs = [...files.keys()].some((f) => /\.jsx?$/.test(f))
  const hasTs = [...files.keys()].some((f) => /\.tsx?$/.test(f))
  const results = [
    hasTs ? typecheck(project, 'tsconfig.json') : [],
    hasJs ? typecheck(project, 'tsconfig.js.json') : []
  ]
  for (const d of results.flat()) {
    const item = d.file === undefined ? undefined : files.get(d.file)
    if (item === undefined) { fail('tsc', `${d.code}: ${d.message}`); continue }
    if (!failures.has(item.key)) failures.set(item.key, [])
    failures.get(item.key).push(d)
  }
  console.log(`check-snippets: tsc ran over ${files.size} listing(s) in ${((Date.now() - started) / 1000).toFixed(1)}s`)
}
for (const [key, diagnostics] of failures) {
  const item = toCompile.find((l) => l.key === key)
  const where = `content/${item.kind}/snippets/${item.id}.txt ${item.name}${item.file !== undefined ? ` (${item.file}, ${item.role})` : ''}`
  for (const d of diagnostics.slice(0, 3)) fail(where, `line ${d.line}: ${d.code} ${d.message.length > 260 ? `${d.message.slice(0, 260)}...` : d.message}`)
  if (diagnostics.length > 3) fail(where, `... ${diagnostics.length - 3} more`)
}

if (MARK_PASSING) {
  const marked = new Map()
  for (const item of toCompile.filter((l) => l.verify.assumed === true && !failures.has(l.key))) {
    const file = path.join(ROOT, 'content', item.kind, 'snippets', `${item.id}.txt`)
    const text = marked.get(file) ?? fs.readFileSync(file, 'utf8')
    marked.set(file, text.replace(new RegExp(`^=== ${item.name.replace(/[.]/g, '\\.')} ===$`, 'm'), `=== ${item.name} compile ===`))
  }
  for (const [file, text] of marked) fs.writeFileSync(file, text)
  console.log(`check-snippets: marked ${toCompile.filter((l) => l.verify.assumed === true && !failures.has(l.key)).length} listing(s) as compile`)
}

if (KEEP && project !== undefined) console.log(`check-snippets: project kept at ${project}`)
else if (project !== undefined) fs.rmSync(project, { recursive: true, force: true })

const byReason = new Map()
for (const l of skipped) byReason.set(l.verify.reason, (byReason.get(l.verify.reason) ?? 0) + 1)
if (flag('--skips')) for (const [reason, n] of [...byReason].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(4)} skipped: ${reason}`)

if (problems.length > 0) {
  console.error(`check-snippets: ${problems.length} problem(s)\n` + problems.slice(0, LIMIT).map((p) => `  ${p}`).join('\n') + (problems.length > LIMIT ? `\n  ... ${problems.length - LIMIT} more` : ''))
  process.exit(1)
}
console.log(`check-snippets: ${listings.length} script listing(s) in ${documents.length} document(s): ${toCompile.length} type-checked, ${skipped.length} skipped with a reason`)
