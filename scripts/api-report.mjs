#!/usr/bin/env node
/**
 * Writes, and in CI verifies, the list of names each package exports, and the tier each name is in.
 *
 * Fifty of the fifty-one published packages re-export a `utils`, `declarations` or `constants`
 * module wholesale, across 700 `export *` lines. The public API is therefore not a decision: a helper
 * added to `utils.ts` on a Tuesday is public API on Friday's release, and after the freeze it is
 * frozen public API for the life of the major, without anyone having chosen it. Reviewing the surface
 * once, while the mechanism keeps adding to it silently, is a cleanup that starts decaying the day it
 * lands.
 *
 * So the surface is checked in, with a promise attached to every name. `api/<package>.api.txt` holds
 * the exported names of the package entry point, and `api/<package>.<subpath>.api.txt` those of each
 * other subpath of its `exports` map (`@stone-js/testing/http` is `api/testing.http.api.txt`). One
 * line per name: its tier, its kind, its name, sorted. They are generated from the built declarations,
 * which is the artifact consumers get rather than what `src` happens to contain. Adding a public
 * export, moving one from a tier to another, or removing one becomes a visible line in a pull
 * request, reviewed like any other change.
 *
 * THE TIERS, and the one rule that puts a name in one of them (see STABILITY.md for what each promises):
 *
 *   [api]       Promised by semver. A name is `api` when it is
 *                 (a) cited by the documentation or by an application: the identifier appears in the
 *                     code of a page or a snippet of the site, in the code of a package README, in a
 *                     starter, or in an application of the lab; or
 *                 (b) one of the things an application writes by design, whatever the corpus says:
 *                       - a decorator (a value that returns a class, method, property or parameter
 *                         decorator);
 *                       - a `define*` helper;
 *                       - an error class (`class *Error`), because `error.name` is a handler key;
 *                       - the shape of a configuration key: `*Blueprint`, `*Config`, `*Options`
 *                         (the options of a decorator or of a helper);
 *                       - the `default` export of a subpath (the plugin of a `./cli`).
 *   [spi]       Promised, but with the deprecation notice of one minor version. A name that is not
 *               `api` is `spi` when
 *                 (c) another package of the repository imports it from the package (its `src`, not its
 *                     tests): it is what packages and third parties extend and plug into; or
 *                 (d) it is a type that an `api` or `spi` name needs in its own declaration: a member,
 *                     a parameter, a return type or a base type. A consumer has to be able to name it
 *                     to call or to implement the thing that mentions it.
 *   [internal]  Everything else: the plumbing (`Meta*`, `Set*`, `*_KEY`, the blueprint middleware),
 *               not promised. It is listed because it is reachable, not because it is public.
 *
 * What counts as "cited" is read from the files git knows (tracked, or untracked and not ignored, so
 * the answer does not depend on a file having been added yet) and never from a build output:
 *   - code files (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.mts`, `.cts`) and the `.txt`
 *     snippets of the site: every identifier in them;
 *   - Markdown (the READMEs, and the documents of starters and lab): the identifiers inside code
 *     spans and fenced blocks only, so that the word `Service` in a sentence is not a citation of the
 *     decorator;
 *   - the JSON pages of the site: the identifiers inside `<code>` elements;
 *   - and a name written as one plain lowercase word (`adapters`, `hash`, `only`) is a common
 *     English or JavaScript word, so it counts only when it is imported from a `@stone-js/*` package.
 * A `CHANGELOG.md` is never read: it lists every name a release touched, which cites nothing.
 * The corpus is `stone-js-website/{content,app}`, the README of every package and the root README,
 * `stone-js-starters`, `stone-js-blog-starters` and `stone-js-lab`. A name is matched by its text, not
 * by the package it came from: a documented `Page` promotes every `Page`. That errs on the side of
 * promising more, which is the cheap side to be wrong on.
 *
 * Nothing in the rule names a symbol. A new name is classified by the same rule as the others, and the
 * report fails until the line is committed, so a name never becomes public, or changes what is
 * promised about it, without a diff to review. A renamed or removed symbol needs no edit here.
 *
 * What it deliberately does not track is signatures. The accident this guards against is a name
 * becoming public without a decision, and the kind is enough to catch a value quietly becoming a
 * type. Signature-level drift needs a full API extractor and a per-package configuration, and it can
 * be added later without changing what is written here.
 *
 *   node scripts/api-report.mjs              # write the reports
 *   node scripts/api-report.mjs --check      # fail when they differ from what is committed
 *   node scripts/api-report.mjs --summary    # also print how the names fall into the tiers, and why
 *   node scripts/api-report.mjs --why Name   # say in which tier a name is, in each package, and why
 *
 * Run after a build: the reports come from `dist`.
 */
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

// `typescript` is CommonJS, and its default export under Node's ESM interop is not the namespace,
// so the enums it is read for come back undefined.
const ts = createRequire(import.meta.url)('typescript')

const check = process.argv.includes('--check')
const summary = process.argv.includes('--summary')
const outDir = 'api'

const TIERS = ['api', 'spi', 'internal']

/** The corpus whose identifiers make a name cited. Paths are relative to the root of the repository. */
const CORPUS_ROOTS = ['stone-js-website/content', 'stone-js-website/app', 'stone-js-starters', 'stone-js-blog-starters', 'stone-js-lab']
const CODE_EXTENSIONS = /\.(?:ts|tsx|js|jsx|mjs|cjs|mts|cts)$/
const MARKDOWN_EXTENSIONS = /\.md$/

const DECORATOR_TYPE = /(?:^|\b)(?:Class|Method|Property|Parameter|Accessor)Decorator\b|\bProposal\w*Decorator\b/
const IDENTIFIER = /[A-Za-z_$][\w$]*/g
const PLAIN_WORD = /^[a-z]+$/
const NAMED_IMPORT = /\b(?:import|export)\s+(?:type\s+)?[\w$\s,*]*?\{([^}]*)\}\s*from\s*['"](@stone-js\/[^'"/]+)(\/[^'"]+)?['"]/g

/** The kind of a declaration, as one word a reader can scan. */
function kindOf (symbol) {
  const flags = symbol.getFlags()
  const f = ts.SymbolFlags

  if (flags & f.Alias) { return 'alias' }
  if (flags & f.Class) { return 'class' }
  if (flags & f.Interface) { return 'interface' }
  if (flags & f.TypeAlias) { return 'type' }
  if (flags & f.Enum || flags & f.EnumMember) { return 'enum' }
  if (flags & f.Function || flags & f.Method) { return 'function' }
  if (flags & f.Module) { return 'namespace' }
  if (flags & f.Variable || flags & f.Property) { return 'const' }

  return 'unknown'
}

/** The names a `{ a, type b, c as d }` clause imports: what is on the left of `as`, without `type`. */
function specifiers (clause) {
  return clause
    .split(',')
    .map((specifier) => specifier.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0].trim())
    .filter((name) => name !== '')
}

/**
 * The files of the repository, relative to its root: tracked, or untracked and not ignored.
 *
 * Asking git rather than walking the disk keeps `node_modules`, builds and generated folders out
 * without a list to maintain, and including the untracked files makes a local run agree with what CI
 * will see once the files are committed.
 */
function repositoryFiles () {
  const listed = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf-8', maxBuffer: 256 * 1024 * 1024 })

  return listed.split('\0').filter((file) => file !== '' && existsSync(file)).sort()
}

/** The text of the code spans and fenced blocks of a Markdown document, and nothing else. */
function markdownCode (text) {
  const spans = []

  for (const match of text.matchAll(/(`{3,}|~{3,})[^\n]*\n([\s\S]*?)\1/g)) { spans.push(match[2]) }
  for (const match of text.matchAll(/`([^`\n]+)`/g)) { spans.push(match[1]) }

  return spans.join('\n')
}

/** The text of the `<code>` elements found in any string of a parsed JSON page. */
function jsonCode (value, spans = []) {
  if (typeof value === 'string') {
    for (const match of value.matchAll(/<code>([\s\S]*?)<\/code>/g)) { spans.push(match[1]) }
  } else if (Array.isArray(value)) {
    for (const item of value) { jsonCode(item, spans) }
  } else if (value !== null && typeof value === 'object') {
    for (const item of Object.values(value)) { jsonCode(item, spans) }
  }

  return spans
}

/**
 * Every identifier a piece of code mentions, and the names it imports from a `@stone-js/*` package.
 *
 * Imports are read by pattern and not by the checker, because the corpus is made of snippets that
 * are not programs. Multi-line braces, `type` modifiers and `as` are handled; a namespace import
 * names nothing in particular and is left out.
 */
function addMentions (code, mentioned, imported) {
  for (const word of code.match(IDENTIFIER) ?? []) { mentioned.add(word) }

  for (const match of code.matchAll(NAMED_IMPORT)) {
    for (const name of specifiers(match[1])) { imported.add(name) }
  }
}

/** The identifiers that make a name cited, from the corpus. */
function readCorpus (files) {
  const mentioned = new Set()
  const imported = new Set()

  for (const file of files) {
    // A changelog lists every name a release touched, including the ones it removed: it is written
    // by the release, not by someone explaining what to use, so it promotes nothing.
    if (/(?:^|\/)CHANGELOG\.md$/.test(file)) { continue }

    const inCorpus = CORPUS_ROOTS.some((root) => file.startsWith(`${root}/`))
    const isReadme = /^(?:stone-js[^/]*\/)?README\.md$/.test(file)

    if (!inCorpus && !isReadme) { continue }

    if (CODE_EXTENSIONS.test(file) || (file.startsWith('stone-js-website/content/') && file.endsWith('.txt'))) {
      addMentions(readFileSync(file, 'utf-8'), mentioned, imported)
    } else if (MARKDOWN_EXTENSIONS.test(file)) {
      addMentions(markdownCode(readFileSync(file, 'utf-8')), mentioned, imported)
    } else if (file.startsWith('stone-js-website/content/') && file.endsWith('.json')) {
      addMentions(jsonCode(JSON.parse(readFileSync(file, 'utf-8'))).join('\n'), mentioned, imported)
    }
  }

  return { mentioned, imported }
}

/**
 * What each package imports from the others, by `src` only: `@stone-js/name/subpath` to the set of names.
 *
 * Tests import the package they test and the testing helpers, which says nothing about what a package
 * offers to the others.
 */
function readCrossPackageImports (files, directoryOf) {
  const used = new Map()

  for (const file of files) {
    const own = /^(stone-js[^/]*)\/src\//.exec(file)

    if (own === null || !CODE_EXTENSIONS.test(file)) { continue }

    for (const match of readFileSync(file, 'utf-8').matchAll(NAMED_IMPORT)) {
      if (directoryOf.get(match[2]) === own[1]) { continue }

      const key = `${match[2]}${match[3] ?? ''}`
      const names = used.get(key) ?? new Set()

      for (const name of specifiers(match[1])) { names.add(name) }
      used.set(key, names)
    }
  }

  return used
}

/** The first `.d.ts` an `exports` entry leads to, following conditions in the order they are written. */
function typesTarget (entry) {
  if (typeof entry === 'string') { return entry.endsWith('.d.ts') ? entry : undefined }
  if (entry === null || typeof entry !== 'object') { return undefined }
  if (typeof entry.types === 'string') { return entry.types }

  for (const condition of Object.values(entry)) {
    const found = typesTarget(condition)
    if (found !== undefined) { return found }
  }

  return undefined
}

/**
 * The surfaces of a package: its entry point, and each other subpath of its `exports` map that has
 * types. A subpath that is only JavaScript or JSON (`./package.json`, a schema) has no names to list.
 */
function surfacesOf (directory, manifest) {
  const short = manifest.name.replace('@stone-js/', '')
  const found = new Map()

  for (const [subpath, entry] of Object.entries(manifest.exports ?? {})) {
    if (!subpath.startsWith('.')) { continue }

    const target = typesTarget(entry)

    if (target !== undefined) { found.set(subpath, target) }
  }

  if (!found.has('.')) { found.set('.', manifest.types ?? './dist/index.d.ts') }

  return [...found].map(([subpath, target]) => ({
    package: manifest.name,
    directory,
    subpath,
    entry: resolve(directory, target),
    file: join(outDir, `${short}${subpath === '.' ? '' : `.${subpath.replace(/^\.\//, '').replace(/\//g, '.')}`}.api.txt`)
  }))
}

/** The newest modification time under a directory, or 0 when it does not exist. */
function newestMtime (dir) {
  if (!existsSync(dir)) return 0

  let newest = 0

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    newest = Math.max(newest, entry.isDirectory() ? newestMtime(path) : statSync(path).mtimeMs)
  }

  return newest
}

/**
 * Refuse to write a baseline from a build that no longer matches its sources.
 *
 * The report reads `dist`, so a stale one writes a false surface: after a branch switch, a rebase or
 * a merge, `dist` is whatever the last build left, and regenerating then **removes names the
 * baseline correctly had** or carries another branch's additions into this one. Measured three times
 * in one day, each caught only because `api:check` failed afterwards.
 *
 * Only the write path checks this. On `--check` a stale `dist` produces a diff, which is already the
 * right answer, and CI builds before checking anyway.
 *
 * @param packages - The package directories to verify.
 */
function assertFreshBuild (packages) {
  const stale = packages.filter((pkg) => newestMtime(join(pkg, 'src')) > newestMtime(join(pkg, 'dist')))

  if (stale.length === 0) return

  console.error(
    `✖ ${stale.length} package(s) have sources newer than their build, so the report would describe\n` +
    'a surface that no longer exists:\n' +
    stale.map((pkg) => `  ${pkg}`).join('\n') +
    '\n\nBuild them first (`pnpm run build:ci`, or `npx rollup -c` in each), then run this again.\n' +
    'If `api:check` reported a name as REMOVED on code you did not touch, the committed baseline is\n' +
    'right and your build is old: rebuild rather than regenerate.'
  )
  process.exit(1)
}

/** Whether a value is a decorator, or builds one: its type, or what calling it returns, is a decorator type. */
function isDecorator (checker, symbol, declaration) {
  const type = checker.getTypeOfSymbolAtLocation(symbol, declaration)

  if (DECORATOR_TYPE.test(checker.typeToString(type))) { return true }

  return type.getCallSignatures().some((signature) => DECORATOR_TYPE.test(checker.typeToString(checker.getReturnTypeOfSignature(signature))))
}

/**
 * The names a surface exports, each with what the rule needs to know about it.
 *
 * `export *` is followed by the checker, so a name reached through three re-exports is reported the
 * same as one written on the entry point itself: which is what a consumer sees.
 */
function readSurface (program, checker, surface) {
  const source = program.getSourceFile(surface.entry)

  if (source === undefined) { return undefined }

  const moduleSymbol = checker.getSymbolAtLocation(source)

  if (moduleSymbol === undefined) { return [] }

  return checker.getExportsOfModule(moduleSymbol).map((symbol) => {
    // An alias is what `export *` produces; resolving it gives the kind of the thing itself, which
    // is what a consumer can do with the name.
    const target = (symbol.getFlags() & ts.SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(symbol) : symbol
    const kind = kindOf(target)
    const declaration = target.valueDeclaration ?? target.declarations?.[0]
    const isValue = (kind === 'const' || kind === 'function') && declaration !== undefined

    return {
      surface,
      name: symbol.getName(),
      kind,
      target,
      decorator: isValue && isDecorator(checker, target, declaration),
      tier: undefined,
      reason: undefined
    }
  })
}

/** The symbols a declaration refers to by name in its own types: members, parameters, results, bases. */
function referencedTargets (checker, symbol) {
  const found = new Set()

  const visit = (node) => {
    let entity

    if (ts.isTypeReferenceNode(node)) { entity = node.typeName } else if (ts.isExpressionWithTypeArguments(node)) { entity = node.expression } else if (ts.isTypeQueryNode(node)) { entity = node.exprName }

    if (entity !== undefined) {
      let referenced = checker.getSymbolAtLocation(entity)

      if (referenced !== undefined && (referenced.getFlags() & ts.SymbolFlags.Alias) !== 0) { referenced = checker.getAliasedSymbol(referenced) }
      if (referenced !== undefined) { found.add(referenced) }
    }

    ts.forEachChild(node, visit)
  }

  for (const declaration of symbol.declarations ?? []) { visit(declaration) }

  return found
}

/** Puts a tier on every record, by the rule written at the top of this file. */
function classify (checker, records, corpus, importedByPackages) {
  // The shape of a configuration key is a type (`CacheConfig`, `GetOptions`, `AuthBlueprint`), and the
  // module blueprint is a value (`cacheBlueprint`). A function that merely ends in the word, such as
  // `createAppRollupConfig`, is neither.
  const isConfigurationShape = (record) => {
    if (record.kind === 'interface' || record.kind === 'type') { return /(?:Blueprint|Config|Options)$/.test(record.name) }

    return record.kind === 'const' && /[a-z]Blueprint$/.test(record.name)
  }
  const bySymbol = new Map()

  for (const record of records) {
    const list = bySymbol.get(record.target) ?? []
    list.push(record)
    bySymbol.set(record.target, list)
  }

  const isCited = (record) => PLAIN_WORD.test(record.name) ? corpus.imported.has(record.name) : corpus.mentioned.has(record.name)

  /** Why a name is `api` by design, or undefined when the design does not say so. */
  const designReason = (record) => {
    if (record.decorator) { return 'decorator' }
    if (record.name === 'default') { return 'default export' }
    if (record.kind === 'class' && record.name.endsWith('Error')) { return 'error class' }
    if (/^define[A-Z]/.test(record.name) && (record.kind === 'function' || record.kind === 'const')) { return 'define helper' }
    if (isConfigurationShape(record)) { return 'configuration shape' }

    return undefined
  }

  const importedElsewhere = (record) => {
    const key = `${record.surface.package}${record.surface.subpath === '.' ? '' : record.surface.subpath.slice(1)}`
    return importedByPackages.get(key)?.has(record.name) === true
  }

  for (const record of records) {
    if (isCited(record)) {
      record.tier = 'api'
      record.reason = 'cited'
    } else if (designReason(record) !== undefined) {
      record.tier = 'api'
      record.reason = designReason(record)
    } else if (importedElsewhere(record)) {
      record.tier = 'spi'
      record.reason = 'imported by another package'
    }
  }

  // The types a promised name needs in its own declaration are promised too, and so on down: a
  // consumer cannot call or implement what it cannot name.
  const queue = records.filter((record) => record.tier !== undefined)
  const seen = new Set(queue)

  while (queue.length > 0) {
    const record = queue.shift()

    for (const referenced of referencedTargets(checker, record.target)) {
      for (const other of bySymbol.get(referenced) ?? []) {
        if (seen.has(other)) { continue }
        seen.add(other)
        if (other.tier === undefined) {
          other.tier = 'spi'
          other.reason = 'named by a promised declaration'
        }
        queue.push(other)
      }
    }
  }

  for (const record of records) {
    if (record.tier === undefined) {
      record.tier = 'internal'
      record.reason = 'not cited, not used by another package'
    }
  }
}

/** The lines of one surface: tier, kind, name, sorted by tier and then by kind and name. */
function linesOf (records) {
  return records
    .map((record) => ({ tier: record.tier, rest: `${record.kind.padEnd(9)} ${record.name}` }))
    .sort((a, b) => (TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier)) || a.rest.localeCompare(b.rest, 'en'))
    .map(({ tier, rest }) => `${`[${tier}]`.padEnd(10)} ${rest}`)
}

/** `{ name: { tier, kind } }` from the lines of a report. */
function parseLines (lines) {
  const parsed = new Map()

  for (const line of lines) {
    const match = /^\[(\w+)\]\s+(\w+)\s+(\S+)$/.exec(line)
    parsed.set(match === null ? line : match[3], match === null ? { tier: '?', kind: '?' } : { tier: match[1], kind: match[2] })
  }

  return parsed
}

const files = repositoryFiles()

const manifests = readdirSync('.')
  .filter((name) => name.startsWith('stone-js-') && existsSync(join(name, 'package.json')))
  .sort()
  .map((directory) => ({ directory, manifest: JSON.parse(readFileSync(join(directory, 'package.json'), 'utf-8')) }))

const published = manifests
  .filter(({ manifest }) => manifest.private !== true)
  .filter(({ directory, manifest }) => existsSync(resolve(directory, manifest.types ?? './dist/index.d.ts')))

const directoryOf = new Map(manifests.map(({ directory, manifest }) => [manifest.name, directory]))

if (!check) {
  assertFreshBuild(published.map(({ directory }) => directory))
  mkdirSync(outDir, { recursive: true })
}

const surfaces = published.flatMap(({ directory, manifest }) => surfacesOf(directory, manifest))
const notBuilt = surfaces.filter((surface) => !existsSync(surface.entry))

if (notBuilt.length > 0) {
  console.error('✖ declared in an `exports` map, and not built:\n' + notBuilt.map((surface) => `  ${surface.package} "${surface.subpath}": ${surface.entry}`).join('\n'))
  process.exit(1)
}

const program = ts.createProgram(surfaces.map((surface) => surface.entry), {
  noResolve: false,
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  skipLibCheck: true,
  allowJs: false
})
const checker = program.getTypeChecker()

const records = []
const bySurface = new Map()

for (const surface of surfaces) {
  const names = readSurface(program, checker, surface)

  if (names === undefined) {
    console.error(`✖ ${surface.package} "${surface.subpath}": could not read ${surface.entry}`)
    process.exit(1)
  }

  bySurface.set(surface, names)
  records.push(...names)
}

classify(checker, records, readCorpus(files), readCrossPackageImports(files, directoryOf))

const why = process.argv.indexOf('--why')

if (why !== -1) {
  const asked = process.argv[why + 1]
  const found = records.filter((record) => record.name === asked)

  for (const record of found) { console.log(`${record.surface.package}${record.surface.subpath === '.' ? '' : record.surface.subpath}  ${record.kind} ${record.name}  [${record.tier}]  ${record.reason}`) }
  console.log(found.length === 0 ? `✖ no package exports ${asked}` : `${found.length} export(s) of ${asked}`)
  process.exit(found.length === 0 ? 1 : 0)
}

const wanted = new Map(surfaces.map((surface) => [surface.file, linesOf(bySurface.get(surface))]))
const total = records.length
const tierCount = (tier, kind) => records.filter((record) => record.tier === tier && (kind === undefined || record.kind === kind)).length

if (summary || !check) {
  const share = (n) => `${((100 * n) / total).toFixed(1)}%`

  console.log(`${surfaces.length} surfaces of ${published.length} packages, ${total} names: ` +
    TIERS.map((tier) => `${tierCount(tier)} ${tier} (${share(tierCount(tier))})`).join(', '))

  if (summary) {
    const reasons = [...new Set(records.map((record) => `${record.tier} / ${record.reason}`))].sort()

    for (const reason of reasons) { console.log(`${String(records.filter((record) => `${record.tier} / ${record.reason}` === reason).length).padStart(6)}  ${reason}`) }
    console.log(['kind'.padEnd(10), ...TIERS.map((tier) => tier.padStart(9))].join(' '))

    for (const kind of [...new Set(records.map((record) => record.kind))].sort()) {
      console.log([kind.padEnd(10), ...TIERS.map((tier) => String(tierCount(tier, kind)).padStart(9))].join(' '))
    }
  }
}

const committedFiles = existsSync(outDir) ? readdirSync(outDir).filter((name) => name.endsWith('.api.txt')).map((name) => join(outDir, name)) : []
const orphans = committedFiles.filter((file) => !wanted.has(file))

if (!check) {
  for (const [file, lines] of wanted) { writeFileSync(file, `${lines.join('\n')}\n`) }
  for (const file of orphans) { unlinkSync(file) }

  console.log(`✔ ${wanted.size} reports written to ${outDir}/` + (orphans.length > 0 ? `, ${orphans.length} stale one(s) removed` : ''))
  process.exit(0)
}

const problems = []

for (const surface of surfaces) {
  const lines = wanted.get(surface.file)

  if (!existsSync(surface.file)) { problems.push([`✖ ${surface.package} "${surface.subpath}": no committed report at ${surface.file}`]); continue }

  const committed = readFileSync(surface.file, 'utf-8').split('\n').filter(Boolean)

  if (committed.join('\n') === lines.join('\n')) { continue }

  const was = parseLines(committed)
  const now = parseLines(lines)
  const detail = []

  for (const [name, { tier, kind }] of now) {
    const before = was.get(name)

    if (before === undefined) { detail.push(`    + new, ${tier} ${kind} ${name}`) } else if (before.tier !== tier) { detail.push(`    ~ ${name} moves from [${before.tier}] to [${tier}]`) } else if (before.kind !== kind) { detail.push(`    ~ ${name} changes from ${before.kind} to ${kind}`) }
  }

  for (const [name, { tier, kind }] of was) {
    if (!now.has(name)) { detail.push(`    - removed, ${tier} ${kind} ${name}`) }
  }

  problems.push([`✖ ${surface.package} "${surface.subpath}": the public surface changed (${surface.file})`, ...detail])
}

for (const file of orphans) { problems.push([`✖ ${file}: a report for a package or a subpath that no longer exists`]) }

if (problems.length === 0) {
  console.log(`✔ ${surfaces.length} surfaces of ${published.length} packages, ${total} names, all as committed.`)
  process.exit(0)
}

for (const lines of problems) { console.error(lines.join('\n')) }

console.error(
  '\nThe public surface is checked in, with the tier of every name, so a change to what is exported, or to\n' +
  'what is promised about it, is a change to review rather than a side effect of a build or of a\n' +
  'page of the documentation. A name moves between tiers because it started or stopped being cited by the\n' +
  'documentation, a README, a starter or the lab, or because another package started or stopped using it.\n' +
  'If these changes are intended, run `pnpm run api:report` and commit the result with them. A removal, or a\n' +
  'name leaving `[api]`, is breaking: it needs a changeset that says so.'
)
process.exit(1)
