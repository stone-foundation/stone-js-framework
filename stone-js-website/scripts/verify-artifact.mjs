// Fails when the folder that is about to be deployed holds a module of the server (`.mjs`) or a source map (`.map`).
//   node scripts/verify-artifact.mjs [dist]        (`dist` defaults to the site's own)
// Run by the deploy workflow between the build and the upload, so a bundle that comes back (a build option, a new tool) stops the
// deploy instead of reaching https://stonejs.dev.
import path from 'node:path'
import fs from 'node:fs'
import { ROOT } from './lib/content.mjs'
import { forbiddenFiles } from './lib/artifact.mjs'

const dist = path.resolve(process.argv[2] ?? path.join(ROOT, 'dist'))
if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error(`verify-artifact: ${dist} has no index.html, so there is nothing to deploy`)
  process.exit(1)
}
const found = forbiddenFiles(dist)
if (found.length > 0) {
  console.error(`verify-artifact: ${found.length} file(s) must not be deployed (a server module or a source map):\n${found.slice(0, 20).map((file) => `  ${file}`).join('\n')}${found.length > 20 ? `\n  ... ${found.length - 20} more` : ''}`)
  process.exit(1)
}
console.log('verify-artifact: no server module and no source map in the folder to deploy')
