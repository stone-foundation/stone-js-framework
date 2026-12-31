import fsExtra from 'fs-extra'
import { ConfigurationPriority, Environment, IBlueprint } from '@stone-js/core'
import { NextPipe } from '@stone-js/pipeline'
import { buildPath } from '@stone-js/filesystem'
import { LoadedStonePlugin } from './loadPlugins'
import { StoneReporter } from '../StoneReporter'
import { ConsoleContext } from '../declarations'
import { serveCommandOptions } from '../commands/ServeCommand'
import { PluginContributions, createStonePluginContext } from './StonePluginContext'

const { emptyDirSync, outputFileSync } = fsExtra

/**
 * Where a plugin writes what it generates, by convention.
 *
 * Kept private: a plugin author writes the path themselves, `plugins/x.mjs`, and a second public
 * name for one word would be one more thing frozen at the API freeze for nothing.
 */
const PLUGINS_DIR = 'plugins'

/**
 * The build-phase hooks a plugin can expose, run at distinct moments of the lifecycle.
 */
type PluginHook = 'onPrepare' | 'onBundle'

/**
 * Read a blueprint value as a string array, tolerating whatever a blueprint might return.
 *
 * @param value - The raw blueprint value.
 * @returns The value when it is an array, otherwise an empty array.
 */
function asStringArray (value: unknown): string[] {
  return Array.isArray(value) ? value : []
}

/**
 * Where the CLI writes the module that carries the environment, relative to `.stone`.
 *
 * Under `plugins/` for the reason every generated module is: that directory is emptied at the start
 * of each run, so the module is always the one this run wrote, and it outlives the scratch directory
 * a build deletes when it ends. Kept private, like {@link PLUGINS_DIR}: it is not for plugins to know.
 */
const ENVIRONMENT_MODULE = 'plugins/stone-environment.mjs'

/**
 * What a registered command is, as far as its name is concerned.
 *
 * Read from `stone.adapter.commands`, the list the CLI's own blueprint carries and the command router
 * dispatches from, so what a plugin is told and what the router runs cannot disagree.
 */
interface RegisteredCommand {
  options?: { name?: string, alias?: string | string[] }
}

/**
 * Resolve what the user typed after `stone` to the name its command is registered under.
 *
 * `stone dev` and `stone serve` are the same command, `stone prod` and `stone build` too. A plugin
 * (and the CLI's own environment rule) asks which command is running, and it must not have to know
 * every alias to answer: the answer is always the registered name. The registered commands are read
 * from the blueprint, so the ones a plugin adds (`stone mcp`) resolve like the built-in ones. A word
 * that matches no registered command (a script the project defines, for instance) is returned as typed.
 *
 * @param context - The CLI build context, whose blueprint lists the registered commands.
 * @param typed - What the user typed after `stone`.
 * @returns The registered name of the command, or the word itself when none matches.
 */
function canonicalCommandName (context: ConsoleContext, typed: string): string {
  const commands = context.blueprint.get<RegisteredCommand[]>('stone.adapter.commands', []) ?? []
  const registered = commands.find(({ options }) => {
    return options?.name === typed || [options?.alias ?? []].flat().includes(typed)
  })

  return registered?.options?.name ?? typed
}

/**
 * Tell whether a command is a developer working on the application right now.
 *
 * Taken from the registered command, so typing `stone dev` or `stone serve` means the same thing here
 * as it does to the command router. Nothing else qualifies: `stone preview` runs an artifact that was
 * built, and a custom command is as likely to run in a deployment as on a laptop.
 *
 * @param command - The registered name of the command, see {@link canonicalCommandName}.
 * @returns `true` for the dev server.
 */
function isDevelopmentCommand (command: string): boolean {
  return command === serveCommandOptions.name
}

/**
 * The module a development run contributes, as source.
 *
 * It is a configuration, not a blueprint statement, and the difference is the whole point. A raw
 * statement injected into the entry lands in the entry's own `configure` step, which runs after every
 * application configuration and so overrides what the application chose. A configuration at
 * {@link ConfigurationPriority.Sources} runs before all of them, which makes the application win by
 * construction instead of by the CLI guessing what the application meant.
 *
 * It also fills a gap rather than forcing a value. The framework defaults `stone.env` to production,
 * and `defineStoneApp` / `@StoneApp` merge that default into what the application declares, so the
 * value is already there by the time a configuration runs. Only the default (or no value at all) is
 * replaced: anything else was chosen, and stays. The one choice this cannot honour is an explicit
 * `production` declared on the application itself, which is the same value as the default; a
 * configuration can pin it.
 *
 * @returns The module source.
 */
function environmentModule (): string {
  return [
    '// Generated by the Stone.js CLI for `stone dev`. It is rewritten on every run: do not edit it.',
    "import { defineConfig } from '@stone-js/core'",
    '',
    'export const stoneEnvironment = defineConfig((blueprint) => {',
    "  const current = blueprint.get('stone.env')",
    '',
    `  if (current === undefined || current === '${Environment.Production}') {`,
    `    blueprint.set('stone.env', '${Environment.Development}')`,
    '  }',
    `}, { priority: ${ConfigurationPriority.Sources} })`,
    ''
  ].join('\n')
}

/**
 * Contribute the environment the running command implies, when it implies one.
 *
 * The CLI is the only part of the stack that knows which command is running, and the kernel must not
 * learn it from the platform, so the value travels the same road as every other thing the build adds:
 * a generated module joined to the application's modules. A development run writes one; any other
 * command writes nothing, so a production build carries no code of this kind and keeps the framework
 * default.
 *
 * @param context - The CLI build context, whose blueprint accumulates the contributed modules.
 * @param command - The command driving the run.
 */
function contributeEnvironment (context: ConsoleContext, command: string): void {
  if (!isDevelopmentCommand(command)) { return }

  const specifier = `./${ENVIRONMENT_MODULE}`
  const modules = context.blueprint.get<string[]>('stone.builder.pluginModules', [])

  outputFileSync(buildPath(ENVIRONMENT_MODULE), environmentModule(), 'utf-8')

  if (!modules.includes(specifier)) {
    context.blueprint.set('stone.builder.pluginModules', [...modules, specifier])
  }
}

/**
 * The command driving this run, under the name it is registered with.
 *
 * The word the user typed is resolved through {@link canonicalCommandName}: `stone dev` is `serve`.
 *
 * @param context - The CLI build context.
 * @returns `build` when the run carries no command, as it always has.
 */
function currentCommand (context: ConsoleContext): string {
  return canonicalCommandName(context, context.event.getMetadataValue<string>('_task') ?? 'build')
}

/**
 * Run one lifecycle hook across every loaded plugin, once.
 *
 * Contributions accumulate on the blueprint (`stone.builder.pluginModules` / `pluginBlueprints`),
 * seeded from what earlier phases already stashed, so the phases compose in priority order
 * (prepare → bundle → entry generation) without clobbering one another.
 *
 * @param context - The CLI build context.
 * @param hook - The hook to run (`onPrepare` or `onBundle`).
 * @param announce - Whether to announce auto-discovered plugins (only the prepare phase does).
 */
async function runPluginHook (context: ConsoleContext, hook: PluginHook, announce: boolean): Promise<void> {
  const loaded = context.blueprint.get<LoadedStonePlugin[]>('stone.builder.loadedPlugins', [])

  if (loaded.length === 0) { return }

  const command = currentCommand(context)
  const reporter = StoneReporter.create(context.commandOutput)
  const contributions: PluginContributions = {
    modules: asStringArray(context.blueprint.get('stone.builder.pluginModules', [])),
    blueprints: asStringArray(context.blueprint.get('stone.builder.pluginBlueprints', []))
  }
  const pluginContext = createStonePluginContext(context, command, reporter, contributions)

  for (const { plugin, source } of loaded) {
    if (announce && source !== 'config') {
      reporter.step(`plugin ${plugin.name} (auto-discovered from ${source})`)
    }
    await plugin[hook]?.(pluginContext)
  }

  context.blueprint.set('stone.builder.pluginModules', contributions.modules)
  context.blueprint.set('stone.builder.pluginBlueprints', contributions.blueprints)
}

/**
 * Codegen-phase middleware: runs every plugin's `onPrepare` hook.
 *
 * Prepended to every builder pipeline (build, dev, preview, console), because codegen is needed
 * wherever the app is assembled, dev included. It writes generated files and stashes the modules
 * and blueprint statements the entry generators weave into the built app. Auto-discovered plugins
 * are announced here, so a build never silently runs first-party build code the developer cannot see.
 *
 * @param context - The CLI build context.
 * @param next - The next pipe.
 * @returns The blueprint.
 */
export const RunStonePluginsPrepareMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  // Emptied at the START of the run, and never at the end. A generated module is imported by the
  // application, so a development server keeps loading it for the whole session: deleting it when
  // some build finished is what gave `ENOENT` from Vite's transform step, in the middle of a session
  // that was working a second earlier. Emptying here gives the other half of the guarantee, that a
  // module left by a plugin no longer installed is never served in place of nothing.
  //
  // Unconditional, before the plugins run and even when none are loaded, because a stale file
  // outliving the plugin that wrote it is exactly the case the emptying exists for.
  emptyDirSync(buildPath(PLUGINS_DIR))

  // The CLI's own contribution comes before the plugins', and independently of them: whether a project
  // has any plugin has nothing to do with which command is running.
  contributeEnvironment(context, currentCommand(context))

  await runPluginHook(context, 'onPrepare', true)

  return await next(context)
}

/**
 * Bundle-phase middleware: runs every plugin's `onBundle` hook.
 *
 * Added only to the production build pipelines, never to dev/preview, because it must fire when the
 * app is actually bundled, not on every build task. It runs after {@link RunStonePluginsPrepareMiddleware}
 * and before the bundler, so a plugin can tune the bundler (e.g. mutate `stone.builder.rollup`/`vite`).
 *
 * @param context - The CLI build context.
 * @param next - The next pipe.
 * @returns The blueprint.
 */
export const RunStonePluginsBundleMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  await runPluginHook(context, 'onBundle', false)
  return await next(context)
}
