// The prompts a docs page shows ("start with your assistant"), for the Markdown twin of the page.
//
// A prompt block does not carry its words: the site picks the prompt a slot shows (`app/services/PromptService.ts`), among those
// whose release (`since`) is out, and fills it from the registry. A module's page gets the module prompt without carrying a block
// at all (`PromptService.place`). The twin must say what the page says, no more: a prompt that relies on an unreleased command
// is hidden on the page, so it is hidden here. This module does that with the site's own pure functions (`app/lib/prompts.ts`,
// read as they are, types removed), and mirrors the two methods of `PromptService` that need the container.
//
// The prompts are optional: a site without `app/lib/prompts.ts` has none, and `loadPrompts` answers `undefined`.
import fs from 'node:fs'
import path from 'node:path'
import { catalog, DEFAULT_LOCALE } from './content.mjs'
import { format } from './markdown.mjs'
import { importTs } from './ts-module.mjs'

/**
 * @param options - `root` (the website), `site` (its origin), `version` (the version the site is built against) and `pages`
 *   (the routable docs pages, `{ id, path }`).
 * @returns `{ place(path, blocks), resolve(block) }`, or `undefined` when the site has no prompts.
 */
export async function loadPrompts ({ root, site, version, pages }) {
  const libFile = path.join(root, 'app/lib/prompts.ts')
  const dataFile = path.join(root, 'app/data/prompts.json')
  if (!fs.existsSync(libFile) || !fs.existsSync(dataFile)) return undefined
  const lib = await importTs(libFile)
  const { ECOSYSTEM } = await importTs(path.join(root, 'app/data/ecosystem.ts'))
  const data = JSON.parse(fs.readFileSync(dataFile, 'utf8'))
  const words = catalog('prompts', DEFAULT_LOCALE, root)
  const modules = ECOSYSTEM.filter((tier) => data.moduleTiers.includes(tier.id)).flatMap((tier) => tier.modules)

  /** What `PromptService.choose` answers: the prompt a slot shows today and its values. */
  const choose = (slot, { module } = {}) => {
    const prompt = lib.chooseForSlot(data.prompts, slot, version)
    if (prompt === undefined) return undefined
    const values = { llms: `${site}/llms.txt`, page: '', package: '', module: '' }
    if (slot === 'docs:modules') {
      const found = modules.find((m) => m.id === module)
      if (found?.href === undefined) return undefined
      return { id: prompt.id, values: { ...values, page: `${site}${found.href}`, package: `@stone-js/${found.id}`, module: found.id } }
    }
    const page = slot.startsWith('docs:') ? pages.find((entry) => entry.id === slot.slice('docs:'.length)) : undefined
    return { id: prompt.id, values: { ...values, page: page === undefined ? '' : `${site}${page.path}` } }
  }

  return {
    /** What `PromptService.place` does: the blocks of a module's page with its module prompt in them, when it is allowed. */
    place (pagePath, blocks) {
      const module = modules.find((m) => m.href === pagePath)?.id
      if (module === undefined || choose('docs:modules', { module }) === undefined) return blocks
      return lib.placePrompt(blocks, { type: 'prompt', slot: 'docs:modules', module })
    },

    /** What a `prompt` block says: its title, its summary and its text in each style, or `undefined` while it is not allowed. */
    resolve (block) {
      const chosen = choose(block.slot, { module: block.module })
      if (chosen === undefined) return undefined
      const { id, values } = chosen
      const item = words.items[id]
      const lines = (style) => lib.fill(lib.joinLines(item.lines ?? item[style]), values)
      return {
        kind: words.kind,
        title: format(item.title, values),
        summary: format(item.summary, values),
        styles: words.style,
        text: { declarative: lines('declarative'), imperative: lines('imperative') },
        note: words.note
      }
    }
  }
}
