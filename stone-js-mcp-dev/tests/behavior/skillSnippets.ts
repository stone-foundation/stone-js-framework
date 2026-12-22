import ts from 'typescript'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * Helpers that let a test run what a skill teaches.
 *
 * A skill is read by an agent that copies its snippets into a project. A snippet that was only ever
 * read by a person can rot without anyone noticing, so the recipe tests read the skill files from
 * disk (they never keep a copy), compile each snippet the way a build would, run it against the real
 * packages and assert the behaviour the skill states. When a skill teaches something false, a test
 * of this suite fails.
 */

/**
 * Where the skills live, relative to the test files. `import.meta.dirname`, not `import.meta.url`: under
 * jsdom the latter is an `http://` address, and a recipe that mounts a browser app runs there.
 */
const SKILLS_ROOT = resolve(import.meta.dirname, '../../skills')

/** What a snippet imports, by specifier. A specifier that is not listed is imported from the package. */
export type SnippetModules = Record<string, () => Promise<unknown> | unknown>

/** The text of a skill file (`stone-js-faas/SKILL.md`, `stone-js-modules/references/cache.md`). */
export const skillFile = (path: string): string => readFileSync(resolve(SKILLS_ROOT, path), 'utf-8')

/** A fenced code block of a skill: its language, its text and the heading it sits under. */
export interface SkillBlock {
  lang: string
  code: string
  heading: string
}

/**
 * Every fenced code block of a skill file, in order.
 *
 * The heading is the nearest `##` or `###` above the block, so a test can ask for "the second `ts`
 * block under Failures" and keep working when the text around it is reworded.
 */
export function skillBlocks (path: string): SkillBlock[] {
  const blocks: SkillBlock[] = []
  let heading = ''
  let open: { lang: string, lines: string[] } | undefined

  for (const line of skillFile(path).split('\n')) {
    if (open === undefined) {
      const fence = /^```(\w*)/.exec(line)
      if (fence !== null) {
        open = { lang: fence[1], lines: [] }
      } else {
        const title = /^#{2,3} (.*)$/.exec(line)
        if (title !== null) { heading = title[1].trim() }
      }
    } else if (line.startsWith('```')) {
      blocks.push({ lang: open.lang, code: open.lines.join('\n'), heading })
      open = undefined
    } else {
      open.lines.push(line)
    }
  }

  return blocks
}

/** The `ts` and `js` blocks under a heading (the heading must contain `heading`), in order. */
export function codeUnder (path: string, heading: string, lang: 'ts' | 'js' | 'tsx' | 'jsx' = 'ts'): string[] {
  const found = skillBlocks(path).filter((block) => block.lang === lang && block.heading.includes(heading))

  if (found.length === 0) { throw new Error(`${path} has no \`${lang}\` block under a heading containing "${heading}".`) }

  return found.map((block) => block.code)
}

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor

/**
 * Runs a snippet as the ES module it is, and returns what it exports.
 *
 * The snippet is compiled the way a build compiles it (types removed, decorators lowered to the
 * 2023-11 semantics the runtime runs on), its imports are read from `modules` or, when not listed,
 * from the package of that name, and its top-level `await` runs. The CommonJS globals do not exist in
 * an ES module, so a snippet that uses one fails here as it fails on the platform. `globals` shadows names
 * the snippet reads, so a test can hand a browser snippet a fake `window` and watch what it does to it.
 */
export async function runSnippet (
  code: string,
  modules: SnippetModules = {},
  options: { jsx?: boolean, globals?: Record<string, unknown> } = {}
): Promise<Record<string, any>> {
  const bare = code.replace(/\/\/.*$/gm, '')
  for (const [name, pattern] of [['module.exports', /\bmodule\.exports\b/], ['exports.x', /(^|[^.\w])exports\./], ['require()', /(^|[^.\w])require\s*\(/]] as const) {
    if (pattern.test(bare)) { throw new Error(`The snippet uses \`${name}\`, which an ES module does not have.`) }
  }

  const compiled = ts.transpileModule(code, {
    fileName: options.jsx === true ? 'snippet.tsx' : 'snippet.ts',
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }
  }).outputText

  const imports = new Map<string, unknown>()

  for (const [, specifier] of compiled.matchAll(/require\("([^"]+)"\)/g)) {
    imports.set(specifier, await (modules[specifier] ?? (async () => await import(specifier)))())
  }

  // The compiler lowers a decorator with `context.metadata` only when `Symbol.metadata` exists, which
  // Node does not define yet. The core falls back to this same symbol when it is missing.
  ;(Symbol as any).metadata ??= Symbol.for('Symbol.metadata')

  // `globals` shadows names the snippet reads (a fake `window`, to watch what a browser snippet does).
  const globals = options.globals ?? {}
  const exported: Record<string, any> = {}
  await new AsyncFunction('require', 'exports', ...Object.keys(globals), compiled)(
    (specifier: string) => imports.get(specifier),
    exported,
    ...Object.values(globals)
  )

  return exported
}

/** What a platform sees of an invocation: it either resolved with a value or rejected. */
export type Outcome = { settled: 'resolved', response: unknown } | { settled: 'rejected', error: unknown }

/** Calls a platform handler the way its runtime does, and reports whether the invocation failed. */
export async function settle (handler: (...args: any[]) => Promise<unknown>, ...args: unknown[]): Promise<Outcome> {
  return await handler(...args).then(
    (response: unknown) => ({ settled: 'resolved', response }),
    (error: unknown) => ({ settled: 'rejected', error })
  )
}
