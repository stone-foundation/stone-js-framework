// Builds the site the way `pnpm build` does its first step (`stone build --ssg`), into a copy of it, so a test can read what a visitor
// would be served without touching the real `dist/`. The copy shares the real `node_modules`, so nothing is installed.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { ROOT } from './content.mjs'

const run = promisify(execFile)
/** Where the site is read from: this one, or another checkout of it (`STONE_SITE_SOURCE=<folder>`), to see what a test says of it. */
const SOURCE = process.env.STONE_SITE_SOURCE ?? ROOT
const SOURCES = ['app', 'assets', 'content', 'llms', 'public', 'index.html', 'stone.config.mjs', 'package.json', 'tsconfig.json']
const built = new Map()

/**
 * Build the site in a temporary copy.
 *
 * @param version - The version the site is built against (what `sync:version` would write into `app/version.ts`); the committed one when omitted.
 * @returns The built folder, and a reader for a page of it (`html('index.html')`).
 */
export async function buildSite (version) {
  const key = version ?? 'committed'
  if (!built.has(key)) {
    built.set(key, (async () => {
      const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-site-'))
      for (const source of SOURCES) fs.cpSync(path.join(SOURCE, source), path.join(copy, source), { recursive: true })
      fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(copy, 'node_modules'), 'dir')
      if (version !== undefined) fs.writeFileSync(path.join(copy, 'app/version.ts'), `export const APP_VERSION = '${version}'\n`)
      // The real binary, not the one seen through the copy: pnpm writes shims that find the CLI relative to their own location.
      await run(path.join(ROOT, 'node_modules/.bin/stone'), ['build', '--ssg'], { cwd: copy, maxBuffer: 64 * 1024 * 1024 })
      const dist = path.join(copy, 'dist')
      return { copy, dist, html: (file) => fs.readFileSync(path.join(dist, file), 'utf8') }
    })())
  }
  return await built.get(key)
}

/** Delete every copy this process built. */
export async function cleanSites () {
  for (const pending of built.values()) fs.rmSync((await pending).copy, { recursive: true, force: true })
  built.clear()
}
