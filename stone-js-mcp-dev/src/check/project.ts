import { join, resolve, dirname, relative } from 'node:path'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import type { CheckProject, PackageFacts, TestConfigFacts, TsconfigFacts } from './declarations'

/** The folders an application's source lives in, by convention. */
const SOURCE_DIRS = ['app', 'src']

/** Folders that never hold the application's own source. */
const SKIPPED_DIRS = new Set(['node_modules', 'dist', 'build', 'coverage', 'docs', '.git', '.stone', '.next', '.turbo'])

/** The most files read and the largest file read: a project is never scanned without bound. */
const MAX_FILES = 5_000
const MAX_BYTES = 1_048_576

/** Where a decorator can be written. */
const TYPESCRIPT_FILE = /\.(?:ts|tsx|mts|cts)$/
const SOURCE_FILE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/

/** What a test config says when it has dealt with decorators. */
const DECORATOR_SEMANTICS = /decoratorSemantics|experimentalDecorators|tsconfigRaw/

/** Test and build configs at the project root. */
const TEST_CONFIG_FILE = /^(?:vitest|vite)\.config\.(?:ts|mts|cts|js|mjs|cjs)$/

/** `@Name(` where a decorator would stand: after a space, a brace, a semicolon or at the start of a line. */
const DECORATOR_SYNTAX = /(?:^|[\s;{}()])@[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*\s*\(/m

/** The module whose import a project should not have. */
const REFLECT_METADATA = 'reflect-metadata'

/** The characters that end what may stand between `import` and the module name. */
const CLAUSE_STOPS = new Set([';', "'", '"'])

/** The characters `^` sees as the end of a line, in a multi-line search. */
const LINE_TERMINATORS = new Set(['\n', '\r', '\u2028', '\u2029'])

const isSpace = (character: string | undefined): boolean => character !== undefined && /\s/.test(character)
const isQuote = (character: string | undefined): boolean => character === "'" || character === '"'

/** Whether `import` at this index is the first word of its line. */
function opensLine (source: string, index: number): boolean {
  let start = index

  while (start > 0 && isSpace(source[start - 1]) && !LINE_TERMINATORS.has(source[start - 1])) { start-- }

  return start === 0 || LINE_TERMINATORS.has(source[start - 1])
}

/** Whether a quoted `reflect-metadata` starts at this index. Either quote mark opens and either closes. */
function isReflectMetadataName (source: string, index: number): boolean {
  return isQuote(source[index]) && source.startsWith(REFLECT_METADATA, index + 1) && isQuote(source[index + 1 + REFLECT_METADATA.length])
}

/**
 * Where what follows an `import` stops: at the first `;`, `'` or `"`, and the spaces just before it.
 *
 * @param source - A source file.
 * @param from - The index to start looking at.
 * @returns The index of the stop (the end of the text when there is none), and where the spaces before it begin.
 */
function readClause (source: string, from: number): { stop: number, spacesFrom: number } {
  let stop = from
  while (stop < source.length && !CLAUSE_STOPS.has(source[stop])) { stop++ }

  let spacesFrom = stop
  while (spacesFrom > 0 && isSpace(source[spacesFrom - 1])) { spacesFrom-- }

  return { stop, spacesFrom }
}

/**
 * Whether the clause that follows the `import` that ends at `after` names the module directly
 * (`import 'x'`), or through a `from` that has a space on each side (`import a from 'x'`).
 */
function namesTheModule (source: string, after: number, { stop, spacesFrom }: { stop: number, spacesFrom: number }): boolean {
  if (spacesFrom === after) { return true }

  return spacesFrom > after + 5 && spacesFrom < stop && source.startsWith('from', spacesFrom - 4) && isSpace(source[spacesFrom - 5])
}

/**
 * Whether a source file imports `reflect-metadata`: `import 'reflect-metadata'` or
 * `import x from 'reflect-metadata'`, with `import` at the start of its line.
 *
 * A walk over the text and not a regular expression: the same pattern written as one backtracks over
 * the whole file for every `import` that opens a line, and a file of a million blank lines holds a
 * scan for minutes. Here every character is read a bounded number of times.
 *
 * @param source - A source file.
 * @returns Whether it imports the module.
 */
function importsReflectMetadata (source: string): boolean {
  // What follows an `import` stops at the same place for every `import` that comes before that
  // place, so it is read once and kept until an `import` comes after it.
  let clause = { stop: -1, spacesFrom: -1 }

  for (let at = source.indexOf('import'); at !== -1; at = source.indexOf('import', at + 1)) {
    const after = at + 'import'.length

    if (!isSpace(source[after]) || !opensLine(source, at)) { continue }
    if (clause.stop <= after) { clause = readClause(source, after + 1) }
    if (isReflectMetadataName(source, clause.stop) && namesTheModule(source, after, clause)) { return true }
  }

  return false
}

/**
 * Where a string literal ends.
 *
 * @param source - A source file.
 * @param from - The index just after the opening mark.
 * @param quote - The opening mark: `"`, `'` or a backtick.
 * @returns The index of the closing mark, or of the end of the line (the end of the file for a template).
 */
function endOfString (source: string, from: number, quote: string): number {
  // A quote or a backtick string ends at its closing mark; the other two end at the line.
  const endsHere = (index: number): boolean => source[index] === quote || (quote !== '`' && source[index] === '\n')
  let index = from

  while (index < source.length && !endsHere(index)) {
    index += source[index] === '\\' ? 2 : 1
  }

  return index
}

/**
 * Blank out what is not code: comments and the inside of strings, keeping every newline.
 *
 * The starters document their decorators in comments (`@NodeHttp() is used to enable...`), and a scan
 * that took those for the real thing would call every starter a decorated project, and every
 * project that mentions `@Get(` in a string one too.
 *
 * @param source - A source file.
 * @returns The same text with comments and string contents replaced by spaces.
 */
function maskNonCode (source: string): string {
  let out = ''
  let i = 0

  const blank = (text: string): string => text.replace(/[^\n]/g, ' ')

  while (i < source.length) {
    const char = source[i]
    const comment = commentLength(source, i)

    if (comment > 0) {
      out += blank(source.slice(i, i + comment))
      i += comment
    } else if (char === '"' || char === "'" || char === '`') {
      const j = endOfString(source, i + 1, char)
      const closed = source[j] === char
      out += char + blank(source.slice(i + 1, j)) + (closed ? char : '')
      i = closed ? j + 1 : j
    } else {
      out += char
      i++
    }
  }

  return out
}

/**
 * Walk a JSON text and drop what `skip` says to drop, never looking inside a string.
 *
 * @param text - The text.
 * @param skip - Called at each position outside a string: how many characters to drop there, or 0 to keep it.
 * @returns What was kept.
 */
function outsideStrings (text: string, skip: (text: string, index: number) => number): string {
  let out = ''
  let inString = false

  for (let i = 0; i < text.length; i++) {
    const character = text[i]

    if (inString) {
      out += character
      if (character === '\\') { out += text[++i] ?? '' } else if (character === '"') { inString = false }
      continue
    }

    const dropped = skip(text, i)

    if (dropped > 0) { i += dropped - 1; continue }
    if (character === '"') { inString = true }
    out += character
  }

  return out
}

/** How long the comment that starts here is, or 0 when none does. */
function commentLength (text: string, index: number): number {
  if (text.startsWith('//', index)) {
    const end = text.indexOf('\n', index)
    return (end === -1 ? text.length : end) - index
  }
  if (text.startsWith('/*', index)) {
    const end = text.indexOf('*/', index + 2)
    return (end === -1 ? text.length : end + 2) - index
  }
  return 0
}

/** 1 when the comma at this position is followed by a closing bracket, so JSON would refuse it. */
function trailingComma (text: string, index: number): number {
  return text[index] === ',' && /^\s*[}\]]/.test(text.slice(index + 1)) ? 1 : 0
}

/**
 * Read JSON that may carry comments and trailing commas, the way `tsconfig.json` does.
 *
 * @param text - The file's content.
 * @returns The parsed value, or `undefined` when it is not JSON even so.
 */
function readJsonc (text: string): unknown {
  try {
    return JSON.parse(outsideStrings(outsideStrings(text, commentLength), trailingComma))
  } catch {
    return undefined
  }
}

/** A file's content, or `undefined` when it is absent, unreadable or too large to be source. */
function readText (path: string): string | undefined {
  try {
    return statSync(path).size > MAX_BYTES ? undefined : readFileSync(path, 'utf-8')
  } catch {
    return undefined
  }
}

/** A JSON file's content as a record, or `undefined`. */
function readJsonFile (path: string): Record<string, unknown> | undefined {
  const text = readText(path)
  const value = text === undefined ? undefined : readJsonc(text)
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

/** The string entries of a record, and nothing else. */
function stringsOf (value: unknown): Record<string, string> {
  return typeof value === 'object' && value !== null
    ? Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
    : {}
}

/**
 * Read the facts of a `package.json` the rules use.
 *
 * @param root - The project root.
 * @returns The facts, or `undefined` when there is no readable `package.json`.
 */
function readPackage (root: string): PackageFacts | undefined {
  const manifest = readJsonFile(join(root, 'package.json'))

  if (manifest === undefined) { return undefined }

  return {
    scripts: stringsOf(manifest.scripts),
    dependencies: { ...stringsOf(manifest.peerDependencies), ...stringsOf(manifest.devDependencies), ...stringsOf(manifest.dependencies) }
  }
}

/**
 * What a `tsconfig.json` says about `experimentalDecorators`, following the `extends` that live in
 * the project. A base that comes from a package (`@tsconfig/node20`) is not followed, and then the
 * answer says it is not determined, rather than guessing the flag is absent.
 *
 * @param path - The tsconfig file.
 * @param seen - The files already followed, so that a loop ends.
 * @returns What it says.
 */
function readTsconfig (path: string, seen: Set<string> = new Set()): TsconfigFacts | undefined {
  const config = seen.has(path) ? undefined : readJsonFile(path)

  if (config === undefined) { return undefined }

  const own = (config.compilerOptions as { experimentalDecorators?: unknown } | undefined)?.experimentalDecorators

  if (typeof own === 'boolean') { return { path, experimentalDecorators: own, determined: true } }

  const parents = [config.extends].flat().filter((entry): entry is string => typeof entry === 'string')
  // The last base wins in TypeScript, so it is read first.
  parents.reverse()
  const inherited = parents.map((entry) => {
    if (!entry.startsWith('.')) { return undefined }
    const file = resolve(dirname(path), entry.endsWith('.json') ? entry : `${entry}.json`)
    return readTsconfig(file, new Set([...seen, path]))
  })

  const flag = inherited.find((facts) => facts?.experimentalDecorators !== undefined)

  return {
    path,
    experimentalDecorators: flag?.experimentalDecorators,
    determined: inherited.every((facts) => facts?.determined === true)
  }
}

/**
 * The Vitest and Vite configs at the project root, and whether each deals with decorators.
 *
 * @param root - The project root.
 * @returns One entry per config file found.
 */
function readTestConfigs (root: string): TestConfigFacts[] {
  return readdirSync(root)
    .filter((name) => TEST_CONFIG_FILE.test(name))
    .map((path) => ({ path, handlesDecorators: DECORATOR_SEMANTICS.test(readText(join(root, path)) ?? '') }))
}

/**
 * Read one source file and record what it says: whether it uses decorator syntax, and whether it
 * imports `reflect-metadata`.
 *
 * @param root - The project root.
 * @param path - The file.
 * @param name - The file's name, whose extension says what it may contain.
 * @param found - Where the files that use either are recorded, as paths relative to the root.
 */
function scanFile (root: string, path: string, name: string, found: { decoratedFiles: string[], reflectMetadataFiles: string[] }): void {
  const source = readText(path)

  if (source === undefined) { return }
  if (importsReflectMetadata(source)) { found.reflectMetadataFiles.push(relative(root, path)) }
  if (TYPESCRIPT_FILE.test(name) && DECORATOR_SYNTAX.test(maskNonCode(source))) { found.decoratedFiles.push(relative(root, path)) }
}

/**
 * Walk the source folders and report the files that use decorator syntax and the files that import
 * `reflect-metadata`.
 *
 * @param root - The project root.
 * @returns The two lists, as paths relative to the root.
 */
function scanSources (root: string): { decoratedFiles: string[], reflectMetadataFiles: string[] } {
  const found: { decoratedFiles: string[], reflectMetadataFiles: string[] } = { decoratedFiles: [], reflectMetadataFiles: [] }
  let budget = MAX_FILES

  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (budget <= 0) { return }
      const path = join(dir, entry.name)

      if (entry.isDirectory()) {
        if (!SKIPPED_DIRS.has(entry.name)) { walk(path) }
      } else if (SOURCE_FILE.test(entry.name)) {
        budget--
        scanFile(root, path, entry.name, found)
      }
    }
  }

  for (const name of SOURCE_DIRS) {
    const dir = join(root, name)
    if (existsSync(dir) && statSync(dir).isDirectory()) { walk(dir) }
  }

  // A fixed locale, so that the order of the files in a report is the same on every machine.
  const byName = (a: string, b: string): number => a.localeCompare(b, 'en')

  found.decoratedFiles.sort(byName)
  found.reflectMetadataFiles.sort(byName)

  return found
}

/**
 * Read what the rules need to know about a project's files.
 *
 * Read once and held as plain data, so that the rules stay pure and a test can hand them a project
 * it wrote by hand as easily as one it read.
 *
 * @param root - The project root.
 * @returns The project.
 */
export function readProject (root: string): CheckProject {
  const tsconfig = readTsconfig(join(root, 'tsconfig.json'))

  return {
    root,
    packageJson: readPackage(root),
    tsconfig,
    testConfigs: readTestConfigs(root),
    ...scanSources(root)
  }
}
