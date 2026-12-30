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

/** `import 'reflect-metadata'` and `import x from 'reflect-metadata'`, at the start of a line. */
const REFLECT_METADATA_IMPORT = /^\s*import\s+(?:[^;'"]*\sfrom\s+)?['"]reflect-metadata['"]/m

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
    const two = source.slice(i, i + 2)
    const char = source[i]

    if (two === '//') {
      const end = source.indexOf('\n', i)
      const stop = end === -1 ? source.length : end
      out += blank(source.slice(i, stop))
      i = stop
    } else if (two === '/*') {
      const end = source.indexOf('*/', i + 2)
      const stop = end === -1 ? source.length : end + 2
      out += blank(source.slice(i, stop))
      i = stop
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
  const inherited = parents.reverse().map((entry) => {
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
 * Walk the source folders and report the files that use decorator syntax and the files that import
 * `reflect-metadata`.
 *
 * @param root - The project root.
 * @returns The two lists, as paths relative to the root.
 */
function scanSources (root: string): { decoratedFiles: string[], reflectMetadataFiles: string[] } {
  const decoratedFiles: string[] = []
  const reflectMetadataFiles: string[] = []
  let budget = MAX_FILES

  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (budget <= 0) { return }
      const path = join(dir, entry.name)

      if (entry.isDirectory()) {
        if (!SKIPPED_DIRS.has(entry.name)) { walk(path) }
      } else if (SOURCE_FILE.test(entry.name)) {
        budget--
        const source = readText(path)

        if (source === undefined) { continue }
        if (REFLECT_METADATA_IMPORT.test(source)) { reflectMetadataFiles.push(relative(root, path)) }
        if (TYPESCRIPT_FILE.test(entry.name) && DECORATOR_SYNTAX.test(maskNonCode(source))) { decoratedFiles.push(relative(root, path)) }
      }
    }
  }

  for (const name of SOURCE_DIRS) {
    const dir = join(root, name)
    if (existsSync(dir) && statSync(dir).isDirectory()) { walk(dir) }
  }

  // A fixed locale, so that the order of the files in a report is the same on every machine.
  const byName = (a: string, b: string): number => a.localeCompare(b, 'en')

  return { decoratedFiles: decoratedFiles.sort(byName), reflectMetadataFiles: reflectMetadataFiles.sort(byName) }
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
