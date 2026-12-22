import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const here = dirname(fileURLToPath(import.meta.url))

/** The folder the skills ship in: `stone-js-mcp-dev/skills`. */
export const SKILLS_ROOT = resolve(here, '..', 'skills')

/** Where a recipe is written before it is imported. Inside `tests/`, so Vite transforms it. */
export const RECIPES_ROOT = join(here, '.skill-recipes')

/**
 * One runnable snippet of a skill.
 *
 * A fenced block opts in to being executed by saying so in its info string, after the language:
 *
 * ````md
 * ```ts recipe=event-accessors
 * export class Application {}
 * ```
 * ````
 *
 * Several blocks of one skill may share a recipe name when they are different files of one
 * application: give each its own `file=Name.ts`. A block without `file=` is `index.ts` (or `index.js`).
 */
export interface Recipe {
  skill: string
  name: string
  files: Array<{ file: string, code: string }>
}

const FENCE = /^```(ts|js|tsx|jsx|env)[ \t]+recipe=([\w-]+)(?:[ \t]+file=([\w./-]+))?[ \t]*\n([\s\S]*?)^```[ \t]*$/gm

/** The names of the skill folders that exist right now. */
export function skillNames (): string[] {
  return readdirSync(SKILLS_ROOT, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && existsSync(join(SKILLS_ROOT, entry.name, 'SKILL.md')))
    .map(entry => entry.name)
    .sort()
}

/** Every `SKILL.md` and `references/*.md` file of a skill, as `[path relative to the skill, text]`. */
export function skillDocuments (skill: string): Array<[string, string]> {
  const root = join(SKILLS_ROOT, skill)
  const documents: Array<[string, string]> = [['SKILL.md', readFileSync(join(root, 'SKILL.md'), 'utf8')]]
  const references = join(root, 'references')

  if (existsSync(references)) {
    for (const entry of readdirSync(references).filter(name => name.endsWith('.md')).sort()) {
      documents.push([`references/${entry}`, readFileSync(join(references, entry), 'utf8')])
    }
  }

  return documents
}

/** Every recipe declared in the documents of the given skills, grouped by skill and name. */
export function extractRecipes (skills: string[]): Recipe[] {
  const recipes = new Map<string, Recipe>()

  for (const skill of skills) {
    for (const [, text] of skillDocuments(skill)) {
      for (const match of text.matchAll(FENCE)) {
        const [, language, name, file, code] = match
        const key = `${skill}/${name}`
        const recipe = recipes.get(key) ?? { skill, name, files: [] }
        recipe.files.push({ file: file ?? `index.${language}`, code })
        recipes.set(key, recipe)
      }
    }
  }

  return [...recipes.values()]
}

/**
 * A recipe that holds test files, which a skill about testing shows.
 *
 * Those files are not imported like application code: the runner imports them while it collects the
 * tests, so their `describe` and `it` become tests of this suite, and the application they test is left
 * to be discovered from the recipe's own directory, the way a real project's tests find `app/`.
 */
export function isSpecRecipe (recipe: Recipe): boolean {
  return recipe.files.some(({ file }) => /\.spec\.[jt]sx?$/.test(file))
}

/** What a loaded recipe gives a test: the exports of each of its files, and all of them as modules. */
export interface LoadedRecipe {
  exports: Record<string, Record<string, unknown>>
  modules: unknown[]
}

/**
 * Write a recipe to disk and import it, the way an application's own files are imported.
 *
 * The code is exactly what the skill shows: nothing is added to it, so a snippet that does not run
 * as written fails here. A recipe imports `@stone-js/*` packages like application code does, which is
 * why the files live under `tests/` and not in a temporary directory.
 */
export async function loadRecipe (recipe: Recipe, options: { cwd?: boolean } = {}): Promise<LoadedRecipe> {
  const directory = join(RECIPES_ROOT, recipe.skill, recipe.name)
  rmSync(directory, { recursive: true, force: true })
  mkdirSync(directory, { recursive: true })

  const loaded: LoadedRecipe = { exports: {}, modules: [] }

  for (const { file, code } of recipe.files) {
    const target = join(directory, file)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, code)
  }

  // Test files are imported alone, from inside the recipe: the application is left for discovery.
  const specs = isSpecRecipe(recipe)
  if (options.cwd === true) { process.chdir(directory) }

  for (const { file } of recipe.files.filter(entry => !specs || /\.spec\.[jt]sx?$/.test(entry.file))) {
    const imported = await import(/* @vite-ignore */ pathToFileURL(join(directory, file)).href) as Record<string, unknown>
    loaded.exports[file] = imported
    loaded.modules.push(...Object.values(imported).filter(value => value !== undefined))
  }

  return loaded
}

/** Remove what the recipes of these skills wrote, and nothing another test file may be using. */
export function cleanRecipes (skills: string[]): void {
  for (const skill of skills) { rmSync(join(RECIPES_ROOT, skill), { recursive: true, force: true }) }
}
