import ts from 'typescript'
import { readFileSync } from 'node:fs'

/** What a snippet imports, by specifier. A specifier that is not listed is a snippet that cannot run. */
export type SnippetModules = Record<string, () => Promise<unknown> | unknown>

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor

/** The README of this package, read from disk: the tests run what it says, so they never copy it. */
export const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf-8')

/** The `ts` code blocks of a README section (a `##` heading and its `###` subsections), in order. */
export function codeBlocks (heading: string): string[] {
  const section = readme.split(/^## /m).find((part) => part.startsWith(`${heading}\n`))

  if (section === undefined) { throw new Error(`The README has no "## ${heading}" section.`) }

  return [...section.matchAll(/^```tsx?\n([\s\S]*?)^```/gm)].map((match) => match[1])
}

/**
 * Runs a README snippet as the module it is, and returns what it exports.
 *
 * The snippet is TypeScript for an ES module: it is compiled the way the build compiles it (types
 * removed, decorators lowered), its imports are read from `modules`, and its top-level `await` runs.
 * The CommonJS globals do not exist in an ES module, so a snippet that uses one fails here, as it fails
 * on the platform. `scope` holds the names a snippet uses without declaring them, such as the model its
 * prose calls `task`.
 */
export async function runSnippet (code: string, modules: SnippetModules, scope: Record<string, unknown> = {}): Promise<Record<string, any>> {
  const globals = new Set<string>()
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) { globals.add(node.text) }
    ts.forEachChild(node, visit)
  }
  visit(ts.createSourceFile('snippet.ts', code, ts.ScriptTarget.ES2022, true))

  for (const name of ['exports', 'module', 'require']) {
    if (globals.has(name)) { throw new Error(`The snippet uses \`${name}\`, which an ES module does not have (the package is "type": "module").`) }
  }

  const compiled = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const imports = new Map<string, unknown>()

  for (const [, specifier] of compiled.matchAll(/require\("([^"]+)"\)/g)) {
    const load = modules[specifier]

    if (load === undefined) { throw new Error(`The snippet imports "${specifier}", which the test does not provide.`) }

    imports.set(specifier, await load())
  }

  // The compiler lowers a decorator with `context.metadata` only when `Symbol.metadata` exists, which
  // Node does not define yet. The core falls back to this same symbol when it is missing.
  ;(Symbol as any).metadata ??= Symbol.for('Symbol.metadata')

  const exported: Record<string, any> = {}
  await new AsyncFunction('require', 'exports', ...Object.keys(scope), compiled)((specifier: string) => imports.get(specifier), exported, ...Object.values(scope))

  return exported
}
