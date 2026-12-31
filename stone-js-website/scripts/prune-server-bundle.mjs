// Takes the server bundle out of the built site, before it is deployed.
//   node scripts/prune-server-bundle.mjs [dist]        (`dist` defaults to the site's own)
// Run by `pnpm build` right after `stone build --ssg`. See scripts/lib/artifact.mjs for why.
import path from 'node:path'
import fs from 'node:fs'
import { ROOT } from './lib/content.mjs'
import { pruneServerBundle } from './lib/artifact.mjs'

const dist = path.resolve(process.argv[2] ?? path.join(ROOT, 'dist'))
if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error(`prune-server-bundle: ${dist} has no index.html, so there is no built site to prune`)
  process.exit(1)
}
const removed = pruneServerBundle(dist)
console.log(`prune-server-bundle: removed ${removed.length} file(s) of the server bundle from ${path.relative(process.cwd(), dist) || '.'}`)
