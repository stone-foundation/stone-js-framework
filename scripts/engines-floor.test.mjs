// What CI tests is what the packages promise: every package.json, the published packages, the CLI, the
// starters and the lab applications included, declares `engines.node` at the version pinned in
// `.nvmrc` (the one every CI job installs), and the README badge says the same.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const root = new URL('..', import.meta.url).pathname
const floor = readFileSync(`${root}.nvmrc`, 'utf8').trim()

const manifests = execFileSync('git', ['ls-files', '*package.json'], { cwd: root, encoding: 'utf8' })
  .split('\n')
  // The website keeps a JSON page called package.json among its content: it is not a manifest.
  .filter((file) => file !== '' && !file.startsWith('stone-js-website/content/'))

test('there are manifests to check', () => {
  assert.ok(manifests.length > 50, `found ${manifests.length}`)
})

test('every package.json declares engines.node at the version CI tests', () => {
  const wrong = manifests
    .map((file) => [file, JSON.parse(readFileSync(`${root}${file}`, 'utf8')).engines?.node])
    .filter(([, node]) => node !== `>=${floor}`)
    .map(([file, node]) => `${file}: ${String(node)}`)

  assert.deepEqual(wrong, [], `expected engines.node to be ">=${floor}" (.nvmrc) in:\n${wrong.join('\n')}`)
})

test('the README badge shows the same floor', () => {
  const readme = readFileSync(`${root}README.md`, 'utf8')

  assert.match(readme, new RegExp(`badge/node-%3E%3D${floor.replaceAll('.', '\\.')}-brightgreen\\.svg`))
})
