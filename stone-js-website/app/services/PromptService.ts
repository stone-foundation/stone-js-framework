import { IBlueprint, Service } from '@stone-js/core'
import { DOCS_TREE } from '../data/docs'
import { ECOSYSTEM } from '../data/ecosystem'
import { PROMPTS, PROMPT_MODULE_TIERS } from '../data/prompts'
import { chooseForSlot, moduleForPage, placePrompt } from '../lib/prompts'
import type { DocDocument } from '../contracts/content/docs'
import type { SiteSettings } from '../contracts/config/site'
import type { ChosenPrompt, PromptValues } from '../contracts/data/prompts'

/**
 * The prompts of the site: which one a slot shows, and what fills its blanks.
 *
 * A prompt is shown only when the site is built against the release that provides what it relies on (`app.version`, the latest
 * `@stone-js/core` on npm), so an unreleased command is never promised. The module prompt is not written once per module: it is
 * one prompt, and a module's page, its package and its address come from the module registry.
 */
@Service({ alias: 'prompts' })
export class PromptService {
  private readonly version: string
  private readonly origin: string

  constructor ({ blueprint }: { blueprint: IBlueprint }) {
    this.version = blueprint.get('app.version') as string
    this.origin = (blueprint.get('app.site') as SiteSettings).url
  }

  /**
   * The prompt a slot shows today.
   *
   * @param slot - `landing:finale`, `docs:<page id>` or `docs:modules`.
   * @param options - `module`: the registry id a module prompt is about.
   * @returns The prompt and its values, or `undefined` when nothing is allowed there yet (or the module is unknown).
   */
  choose (slot: string, options: { module?: string } = {}): ChosenPrompt | undefined {
    const prompt = chooseForSlot(PROMPTS, slot, this.version)
    if (prompt === undefined) return undefined
    const values: PromptValues = { llms: `${this.origin}/llms.txt`, page: '', package: '', module: '' }
    if (slot === 'docs:modules') {
      const module = this.moduleTiers().flatMap((tier) => tier.modules).find((m) => m.id === options.module)
      if (module?.href === undefined) return undefined
      return { id: prompt.id, values: { ...values, page: `${this.origin}${module.href}`, package: `@stone-js/${module.id}`, module: module.id } }
    }
    const page = slot.startsWith('docs:') ? DOCS_TREE.sections.flatMap((section) => section.items).find((entry) => entry.id === slot.slice('docs:'.length)) : undefined
    return { id: prompt.id, values: { ...values, page: page === undefined ? '' : `${this.origin}${page.path}` } }
  }

  /** The registry module whose docs page is at `path`, when it is one a module prompt is made for. */
  moduleAt (path: string): string | undefined {
    return moduleForPage(this.moduleTiers().flatMap((tier) => tier.modules), path)?.id
  }

  /**
   * An article with the module prompt of its page in it, when the page is a module's and the prompt is allowed. The article is
   * not changed, a copy is returned: it is a shared, cached document.
   */
  place (path: string, document: DocDocument): DocDocument {
    const module = this.moduleAt(path)
    if (module === undefined || this.choose('docs:modules', { module }) === undefined) return document
    const blocks = placePrompt(document.blocks, { type: 'prompt', slot: 'docs:modules', module })
    return blocks === document.blocks ? document : { ...document, blocks }
  }

  private moduleTiers (): typeof ECOSYSTEM {
    return ECOSYSTEM.filter((tier) => PROMPT_MODULE_TIERS.includes(tier.id))
  }
}
