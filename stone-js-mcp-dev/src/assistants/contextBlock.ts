import { knowledgeBase } from '../knowledge'
import { renderPitfalls } from '../pitfalls'
import { ProjectFacts, ToolSummary } from './declarations'

/** One skill as the context file lists it. */
export interface ListedSkill {
  name: string
  description?: string
}

/** What the context file is made from. */
export interface ContextInput {
  facts: ProjectFacts
  /** The assistant's skills folder, relative to the project. */
  skillsDir: string
  skills: ListedSkill[]
  /** The MCP server's own tool registry. */
  tools: ToolSummary[]
  version: string
}

/** Rules in the knowledge base that are about building the framework itself, not an application. */
const FRAMEWORK_RULE = /^In (the Stone\.js monorepo|a framework module)\b/

/** Whether a best practice is addressed to the developer of an application. */
export function isApplicationRule (rule: string): boolean {
  return !FRAMEWORK_RULE.test(rule)
}

/** Text that came from outside this file (a description, a name) written as one line, without dashes. */
export function plain (text: string): string {
  return text.replace(/\s+/g, ' ').replace(/\s*[\u2013\u2014]\s*/g, ', ').trim()
}

/** The first sentence of a description, without its final period. */
function firstSentence (text: string): string {
  const line = plain(text)
  const end = /\.(\s|$)/.exec(line)
  return (end === null ? line : line.slice(0, end.index)).replace(/\.$/, '')
}

/** When to open a skill: what its description says to load it for, or else its first sentence. */
function whenToOpen (description: string | undefined): string {
  if (description === undefined) { return 'see its SKILL.md.' }
  const load = /\bLoad when (.+?)(?:\.\s|\.$)/.exec(plain(description))
  let text = load !== null ? `load when ${load[1]}` : firstSentence(description)
  if (text.length > 220) { text = `${text.slice(0, 217).replace(/\s+\S*$/, '')}...` }
  return text.endsWith('.') ? text : `${text}.`
}

/**
 * Write the managed block of an assistant's context file, as lines.
 *
 * It says what is true of this project and of the installed version, and says it by reading the
 * places that already state it: the project's own files, the knowledge base the `stone_*` tools
 * serve (the pitfalls included, which are written once and read here, by the `stone_best_practices`
 * tool and by the brief), the MCP server's tool registry and the skills the package ships. Nothing
 * here is a second copy that could drift from them.
 *
 * @param input - The project facts, the skills, the tools and the version.
 * @returns The lines of the block, without the markers.
 */
export function renderContextBlock (input: ContextInput): string[] {
  const { facts, skillsDir, skills, tools, version } = input
  const lines: string[] = []
  const add = (...more: string[]): void => { lines.push(...more) }

  add(
    '## Stone.js in this project',
    '',
    `Written by \`npx stone mcp --init\` from this project and \`@stone-js/mcp-dev\` ${version}. Edit outside the markers: run the command again after an upgrade to refresh this block and the skills.`,
    '',
    '### This project',
    '',
    `- App: \`${plain(facts.name)}\`, written in ${facts.language}${facts.esm ? ' (ESM)' : ''}.`,
    facts.stoneConfig !== undefined ? `- Build configuration: \`${facts.stoneConfig}\`.` : '- Build configuration: none, the defaults apply.'
  )

  const versioned = (names: Array<{ name: string, version: string, installed: boolean }>): string =>
    names.map((module) => `\`${module.name}\` ${module.version}${module.installed ? '' : ' (declared, not installed)'}`).join(', ')
  const tier = (wanted: (name: string) => boolean): ProjectFacts['modules'] => facts.modules.filter((module) => wanted(module.tier))
  const adapters = tier((name) => name === 'adapter')
  const tooling = tier((name) => name === 'tooling')
  const others = tier((name) => name !== 'adapter' && name !== 'tooling')

  if (facts.modules.length === 0) {
    add('- Stone.js modules: none found in `package.json`.')
  } else {
    add(adapters.length > 0 ? `- Adapters: ${versioned(adapters)}.` : '- Adapters: none installed. An application needs at least one to run.')
    if (others.length > 0) { add(`- Modules: ${versioned(others)}.`) }
    if (tooling.length > 0) { add(`- Tooling: ${versioned(tooling)}.`) }
  }
  if (facts.scripts.length > 0) {
    add(`- Scripts: ${facts.scripts.map((script) => `\`npm run ${script.name}\` (${script.command})`).join(', ')}.`)
  }

  add(
    '',
    '### Pitfalls: never X, always Y',
    '',
    'What goes wrong when a model writes Stone.js from memory, each with the rule that fixes it. Read it before you write code. The `stone_best_practices` tool returns the same list, with the file that proves each rule.',
    '',
    ...renderPitfalls(knowledgeBase.pitfalls)
  )

  add(
    '',
    '### Commands',
    '',
    '- `npx stone dev` serves the app and `npx stone build` builds it.',
    '- Run the tests with `npx stone test` (add `--coverage` for coverage), not with bare `vitest`: it sets the decorator semantics the real kernel needs. A plain Vitest setup needs `decoratorSemantics` from `@stone-js/testing/vitest`.',
    '- Run `npx stone dev` once so the MCP tools below describe the running app and not a console boot.'
  )

  if (skills.length > 0) {
    add(
      '',
      '### Skills',
      '',
      `The skills are in \`${skillsDir}/\`. Open the one that matches the task before you write code:`,
      ''
    )
    for (const skill of skills) { add(`- \`${skill.name}\`: ${whenToOpen(skill.description)}`) }
  }

  add(
    '',
    '### MCP tools',
    '',
    'The `stone` MCP server (`npx stone mcp`, registered for this assistant by `stone mcp --init`) answers from the framework and from this app. Ask it before you guess:',
    '',
    '| Tool | What it gives you |',
    '| --- | --- |'
  )
  for (const tool of tools) {
    const summary = firstSentence(tool.description)
    add(`| \`${tool.name}\` | ${summary.length > 0 ? summary.replaceAll('|', '/') : '(no description)'} |`)
  }
  add(
    '',
    '- Before you use a Stone.js API you are not sure of, call `stone_search` or `stone_concept` instead of answering from memory.',
    '- After you add a route, a provider or an adapter, call `stone_routes`, `stone_providers` or `stone_adapters` to confirm the app registered it.'
  )

  add('', '### Conventions', '')
  for (const practice of knowledgeBase.bestPractices.filter((entry) => isApplicationRule(entry.rule))) {
    add(`- ${plain(practice.rule)}`, `  Why: ${plain(practice.why)}`)
  }

  add(
    '',
    '### Documentation',
    '',
    '- Docs: https://stonejs.dev/docs',
    '- Project anatomy: https://stonejs.dev/docs/start/anatomy',
    '- Routing: https://stonejs.dev/docs/routing',
    '- The incoming event: https://stonejs.dev/docs/essentials/incoming-event',
    '- Testing: https://stonejs.dev/docs/extensions/testing',
    '- The ephemeral context: https://stonejs.dev/docs/foundations/ephemeral-context',
    '- This tooling: https://stonejs.dev/docs/extensions/mcp'
  )

  return lines
}
