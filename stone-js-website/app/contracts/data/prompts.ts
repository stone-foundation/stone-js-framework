/**
 * What the data layer says about a prompt a visitor can copy into an AI assistant: when it may be shown, what it
 * relies on, and where it sits. Its words are in the `prompts` catalog, under `items.<id>`.
 */
export interface PromptFact {
  /** The id, also the key of its words in the catalog. */
  id: string
  /** The first published version that provides every command the prompt relies on. Until the site is built against it, the prompt stays hidden. */
  since: string
  /**
   * What the prompt relies on, as the check proves it: `npm create @stone-js`, `stone <command>`, `npm test`, a package
   * (`@stone-js/testing`), or `@stone-js/<module>` for the module the page is about.
   */
  uses: string[]
  /**
   * Where it sits: `landing:finale`, `docs:<page id>` for one page of the documentation (the page's content carries a
   * `prompt` block for that slot), or `docs:modules` for the page of every module of the registry.
   */
  placements: string[]
}

/** What fills the `{{...}}` of a prompt's text. */
export interface PromptValues {
  /** The site's `llms.txt`, as a full URL. */
  llms: string
  /** The documentation page the prompt is about, as a full URL (a module page, or the page the prompt sits on). */
  page: string
  /** The package of the module the page is about, for a module prompt. */
  package: string
  /** The module's id, for a module prompt. */
  module: string
}

/** A prompt chosen for a slot, with what the words need. */
export interface ChosenPrompt {
  id: string
  values: PromptValues
}
