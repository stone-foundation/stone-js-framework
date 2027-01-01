// What the deployed folder may and may not hold. `stone build --ssg` starts the site's own server to pre-render every page, so it
// writes the server bundle (`server.mjs`, the chunks it loads under `assets/server-*.mjs`) next to the pages. A static host serves
// every file it is given, so the bundle of the server was public at https://stonejs.dev/server.mjs. Nothing a visitor loads needs
// it: the pages are HTML, the browser runs the `.js` files, and the server bundle is a build intermediate.
import fs from 'node:fs'
import path from 'node:path'

/** The server bundle the SSG build leaves in the output: the entry and the chunks it loads, with their source maps. */
export const SERVER_BUNDLE = [/^server\.mjs(\.map)?$/, /^assets\/server-[^/]+\.mjs(\.map)?$/]

/** A file that must never be in the deployed folder: any module of the server (`.mjs`), and any source map (`.map`). */
export const FORBIDDEN = /\.(mjs|map)$/

/** Every file under a folder, as a path relative to it, with forward slashes. */
export function filesUnder (dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    return entry.isDirectory() ? filesUnder(full, base) : [path.relative(base, full).split(path.sep).join('/')]
  })
}

/** Delete the server bundle from a built folder, and return what was deleted. */
export function pruneServerBundle (dist) {
  const removed = filesUnder(dist).filter((file) => SERVER_BUNDLE.some((pattern) => pattern.test(file)))
  for (const file of removed) fs.rmSync(path.join(dist, file))
  return removed
}

/** What a folder holds that it must not: the files a static host would hand to anyone. Empty when the folder can be deployed. */
export function forbiddenFiles (dist) {
  return filesUnder(dist).filter((file) => FORBIDDEN.test(file))
}
