import data from './prompts.json'
import type { PromptFact } from '../contracts/data/prompts'

/**
 * The prompts a visitor can copy into an AI assistant: facts only (when each may be shown, what it relies on, where it sits).
 * Their words are in the `prompts` catalog, keyed by the same ids. `scripts/check-prompts.mjs` proves that every command and
 * package a prompt relies on exists, so a prompt cannot promise what the framework does not ship.
 */
export const PROMPTS = data.prompts as PromptFact[]

/** The tiers of the module registry whose docs pages get the "add this module with your assistant" prompt. */
export const PROMPT_MODULE_TIERS: readonly string[] = data.moduleTiers
