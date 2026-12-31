import { defineBuilderConfig, type BuilderConfig } from '@stone-js/cli'

/**
 * The builder options the CLI reads from `stone.builder`, written the way an application writes them.
 *
 * `ServerBuilder.watchFiles` reads `stone.builder.watcher.debounce` (milliseconds, `120` by default)
 * and the type only knew `watcher.ignored`, so setting it failed to compile while working at run time.
 * An input only: nothing an application reads changes.
 */

export const config: BuilderConfig = { watcher: { ignored: ['dist/**'], debounce: 300 } }

export const onlyTheDebounce: BuilderConfig = { watcher: { debounce: 0 } }

export const defined = defineBuilderConfig({ watcher: { debounce: 250 } })

// A delay is a number of milliseconds.
// @ts-expect-error a string is not a delay
export const notANumber: BuilderConfig = { watcher: { debounce: '300ms' } }
