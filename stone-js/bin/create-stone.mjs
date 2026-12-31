#!/usr/bin/env node
import spawn from 'cross-spawn'
import { dirname, join } from 'node:path'
import { createRequire } from 'node:module'
import { argv, execPath, exit } from 'node:process'

/**
 * The `stone` binary of the `@stone-js/cli` installed next to this package.
 *
 * The binary is found from the installed package, never from the PATH: `pnpm dlx @stone-js/create`
 * and `npx` install the CLI as a dependency and put no `stone` command on the PATH, so asking the
 * shell for `stone` fails with `spawn stone ENOENT`. The package only exposes its entry point, which
 * sits in `dist/` next to `bin/`.
 */
const stoneBin = join(dirname(createRequire(import.meta.url).resolve('@stone-js/cli')), '..', 'bin', 'stone.mjs')

/**
 * Automatically invoke `stone init` from the `@stone-js/cli` entry point.
 * This script forwards CLI arguments, inherits stdio, and exits with the proper code.
 */
const child = spawn(execPath, [stoneBin, 'init', ...argv.slice(2)], {
  stdio: 'inherit',
  shell: false
})

child.on('error', (error) => {
  console.error(`Failed to run "stone init": ${error.message}`)
  exit(1)
})

child.on('close', (code) => {
  exit(code ?? 1)
})
