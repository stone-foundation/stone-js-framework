import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Turns the pre-rendered `/404` page into `dist/404.html`, after the SSG build.
 *
 * GitHub Pages answers an unknown path with the root `404.html`, status 404, whatever the path. The page is rendered as a
 * route (`NotFoundPage`) because the SSG only writes routes; once written, the file moves to where the host looks for it, and
 * `/404` stops being an address of its own.
 */
const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const rendered = join(dist, '404', 'index.html')

if (!existsSync(rendered)) {
  console.error('build-404: dist/404/index.html is missing, so the SSG did not render the /404 page')
  process.exit(1)
}

mkdirSync(dist, { recursive: true })
renameSync(rendered, join(dist, '404.html'))
rmSync(join(dist, '404'), { recursive: true, force: true })
console.log('build-404: dist/404.html')
