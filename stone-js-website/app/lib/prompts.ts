// Pure on purpose: no React, no container, no import that survives compilation. `scripts/check-prompts.mjs` runs these very
// functions, so what the site does with a prompt is what the check proves.
import type { DocBlock } from '../contracts/content/docs'
import type { EcosystemModule } from '../contracts/data/ecosystem'
import type { PromptFact, PromptValues } from '../contracts/data/prompts'

/** The numbers of a `major.minor.patch` version (a pre-release suffix is ignored), or `undefined` when it is not one. */
function parts (version: string): number[] | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version)
  return match === null ? undefined : [Number(match[1]), Number(match[2]), Number(match[3])]
}

/**
 * Compare two versions.
 *
 * @returns Negative when `a` is older than `b`, positive when newer, 0 when equal, `NaN` when either is not a version.
 */
export function compareVersions (a: string, b: string): number {
  const [x, y] = [parts(a), parts(b)]
  if (x === undefined || y === undefined) return NaN
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
}

/** A prompt may be shown once the site is built against the version it needs. A version nobody can read hides it. */
export function isLive (prompt: Pick<PromptFact, 'since'>, version: string): boolean {
  return compareVersions(prompt.since, version) <= 0
}

/**
 * The prompt of a slot: among the prompts placed there that are allowed, the newest `since` (the first listed on a tie).
 * A prompt that needs a later release makes way for the earlier one until that release is out, and replaces it after, with
 * no one flipping anything.
 */
export function chooseForSlot (prompts: readonly PromptFact[], slot: string, version: string): PromptFact | undefined {
  let chosen: PromptFact | undefined
  for (const prompt of prompts) {
    if (!prompt.placements.includes(slot) || !isLive(prompt, version)) continue
    if (chosen === undefined || compareVersions(prompt.since, chosen.since) > 0) chosen = prompt
  }
  return chosen
}

/**
 * The module a docs page is written for. Several modules can share one page (a cloud's HTTP adapter and its generic adapter): the
 * page teaches one of them first, the registry marks it `primary`, and that is the one a prompt installs. Without a mark, the first.
 */
export function moduleForPage (modules: readonly EcosystemModule[], path: string): EcosystemModule | undefined {
  const here = modules.filter((module) => module.href === path)
  return here.find((module) => module.primary === true) ?? here[0]
}

/** The lines of a prompt as the text a visitor copies. */
export function joinLines (lines: readonly string[]): string {
  return lines.join('\n')
}

/** Fill the `{{name}}` of a text. A name with no value is left as it is, so a missing value shows in the check and on the page. */
export function fill (text: string, values: Partial<PromptValues>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (whole, name: string) => (values as Record<string, string | undefined>)[name] ?? whole)
}

/**
 * Where the prompt of a module's page goes: after the page's first section (the install, in every module page), that is
 * before its second `h2`, or at the end when there is no second one. A page that already carries a prompt is left alone: its
 * author placed it.
 *
 * @param blocks - The blocks of the article.
 * @param prompt - The prompt block to add.
 * @returns The same array when nothing is added, a new one otherwise.
 */
export function placePrompt (blocks: readonly DocBlock[], prompt: DocBlock): DocBlock[] {
  if (blocks.some((block) => block.type === 'prompt')) return blocks as DocBlock[]
  const headings = blocks.reduce<number[]>((found, block, index) => (block.type === 'h2' ? [...found, index] : found), [])
  const at = headings.length > 1 ? headings[1] : blocks.length
  return [...blocks.slice(0, at), prompt, ...blocks.slice(at)]
}
