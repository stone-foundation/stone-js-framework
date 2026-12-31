// Tests of what the site says about the stability of the API: the function that chooses it from the published version, and the
// catalogs that give one text per state. A sentence that promises more than the release that is out is how a site loses trust,
// so the boundaries are tested one by one.
//   node --test scripts/stability.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from './lib/content.mjs'
import { importTs } from './lib/ts-module.mjs'

const { stabilityOf } = await importTs(path.join(ROOT, 'app/lib/stability.ts'))
const { choose, isByStability } = await importTs(path.join(ROOT, 'app/lib/stability.ts'))
const { STABILITY_STATES } = await importTs(path.join(ROOT, 'app/contracts/config/stability.ts'))

test('before 0.9.0 the API is not frozen', () => {
  for (const version of ['0.0.1', '0.8.0', '0.8.20', '0.8.99']) assert.equal(stabilityOf(version), 'unfrozen', version)
})

test('0.9.0 freezes it, and it stays frozen for every 0.9 patch', () => {
  for (const version of ['0.9.0', '0.9.1', '0.9.3', '0.9.42']) assert.equal(stabilityOf(version), 'frozen', version)
})

test('1.0.0 is the stable version, and every version after it', () => {
  for (const version of ['1.0.0', '1.0.1', '1.2.0', '2.0.0', '10.4.1']) assert.equal(stabilityOf(version), 'stable', version)
})

test('a pre-release comes before the version it leads to', () => {
  assert.equal(stabilityOf('0.9.0-rc.1'), 'unfrozen')
  assert.equal(stabilityOf('1.0.0-rc.1'), 'frozen')
  assert.equal(stabilityOf('1.0.0-beta'), 'frozen')
  assert.equal(stabilityOf('1.0.1-rc.1'), 'stable')
  assert.equal(stabilityOf('0.9.1-rc.1'), 'frozen')
  assert.equal(stabilityOf('1.0.0+build.5'), 'stable')
})

test('a version nobody can read falls back on the most cautious state', () => {
  for (const version of ['', 'latest', '1.0', '1', 'v1.0.0', ' 1.0.0', '1.0.0 ', 'one.two.three', '1.0.x', '-1.0.0', '1.0.0-', 'undefined']) {
    assert.equal(stabilityOf(version), 'unfrozen', JSON.stringify(version))
  }
  assert.equal(stabilityOf(undefined), 'unfrozen')
  assert.equal(stabilityOf(null), 'unfrozen')
  assert.equal(stabilityOf(1), 'unfrozen')
})

test('the states are in the order a release goes through them', () => {
  assert.deepEqual([...STABILITY_STATES], ['unfrozen', 'frozen', 'stable'])
})

test('choose gives the text of the state, and a plain text to every state', () => {
  const byState = { unfrozen: 'a', frozen: 'b', stable: 'c' }
  assert.equal(choose(byState, 'unfrozen'), 'a')
  assert.equal(choose(byState, 'frozen'), 'b')
  assert.equal(choose(byState, 'stable'), 'c')
  for (const state of STABILITY_STATES) assert.equal(choose('the same', state), 'the same')
  assert.equal(isByStability({ unfrozen: 'a', frozen: 'b' }), false, 'a text that lacks a state is not one per state')
  assert.equal(isByStability(['unfrozen', 'frozen', 'stable']), false)
  assert.equal(isByStability(null), false)
})

// What a visitor reads in each state is in a catalog, as an object keyed by state (`{ "unfrozen": ..., "frozen": ..., "stable": ... }`),
// wherever a sentence depends on the release that is out. The check finds every one of them, so a text added later is held to
// the same rule without anyone remembering to add it here: it gives the three states, and none of them says more than its
// state allows.
const CATALOGS = (dir = path.join(ROOT, 'app')) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const file = path.join(dir, entry.name)
  if (entry.isDirectory()) return CATALOGS(file)
  return entry.name.endsWith('.json') && path.basename(path.dirname(file)) === 'en' && file.includes(`${path.sep}i18n${path.sep}`) ? [file] : []
})

/** Every object of a JSON value that is keyed by (some of) the three states, with where it sits. */
function* byState (value, where) {
  if (typeof value !== 'object' || value === null) return
  if (Object.keys(value).some((key) => STABILITY_STATES.includes(key)) && Object.values(value).every((item) => typeof item === 'string' || typeof item === 'object')) {
    yield [where, value]
    // an object keyed by state that holds groups (`announcement.frozen.badge`) is read by its groups, not entered again
    if (Object.keys(value).every((key) => STABILITY_STATES.includes(key))) return
  }
  for (const [key, item] of Object.entries(value)) yield * byState(item, `${where}.${key}`)
}

const CLAIMS = {
  unfrozen: /\b(is|are) frozen\b|\bis out\b|\bis the stable line\b|\bstable and in production\b|\bstrict semantic versioning\b/i,
  frozen: /\bis out\b|\bis the stable line\b|\bstable and in production\b|\bstrict semantic versioning\b/i
}

const found = CATALOGS().flatMap((file) => [...byState(JSON.parse(fs.readFileSync(file, 'utf8')), path.relative(ROOT, file))])

test('the catalogs say something per state in the passages that speak about stability', () => {
  const where = found.map(([place]) => place)
  assert.ok(where.some((place) => place.startsWith('app/views/landing/i18n/en/landing-faq.json')), 'the FAQ answer about production is not given per state')
  assert.ok(where.some((place) => place.startsWith('app/views/landing/i18n/en/landing-proof.json')), 'the roadmap pillar is not given per state')
  assert.ok(where.some((place) => place.startsWith('app/views/chrome/i18n/en/chrome.json')), 'the announcement is not given per state')
})

for (const [place, texts] of found) {
  test(`${place}: no word of "beta", and no promise a state does not allow`, () => {
    for (const [state, text] of Object.entries(texts)) {
      if (!STABILITY_STATES.includes(state)) continue
      const said = JSON.stringify(text)
      assert.doesNotMatch(said, /\bbeta\b/i, `the ${state} text speaks of a beta`)
      if (state in CLAIMS) assert.doesNotMatch(said, CLAIMS[state], `the ${state} text claims more than ${state} allows: ${said}`)
    }
  })
}

test('a passage given per state gives the states that apply, and the announcement has no bar before the freeze', () => {
  for (const [place, texts] of found) {
    const keys = Object.keys(texts).filter((key) => STABILITY_STATES.includes(key))
    if (place.startsWith('app/views/chrome/i18n/en/chrome.json')) assert.deepEqual(keys, ['frozen', 'stable'], 'the announcement says what is true from 0.9.0 on and is silent before')
    else assert.deepEqual(keys, [...STABILITY_STATES], `${place} must give the three states`)
  }
})

// Outside the passages that vary by state, a text is the same in every release, so it must be true in all of them: it does not
// speak of a beta, of what is "production-ready", of a stable line that is not out yet, or of 1.0 as if it had shipped.
const PLAIN_CLAIMS = /\bbeta\b|production-ready|\bis the stable line\b|\b1\.0 is out\b|\bstable and in production\b/i

/** Every string of a JSON value, with where it sits, leaving out the objects keyed by state, whole or in part (they are checked above). */
function* strings (value, where) {
  if (typeof value === 'string') yield [where, value]
  else if (isByStability(value) || (typeof value === 'object' && value !== null && Object.keys(value).some((key) => STABILITY_STATES.includes(key)))) return
  else if (typeof value === 'object' && value !== null) for (const [key, item] of Object.entries(value)) yield * strings(item, `${where}.${key}`)
}

const JSON_FILES = (dir) => fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const file = path.join(dir, entry.name)
  return entry.isDirectory() ? JSON_FILES(file) : entry.name.endsWith('.json') ? [file] : []
}) : []

test('no public text says beta, production-ready, or that 1.0 is stable or out, unless it is chosen by the release', () => {
  const files = [
    ...CATALOGS(),
    ...JSON_FILES(path.join(ROOT, 'content/docs/en')),
    ...JSON_FILES(path.join(ROOT, 'content/blog/en')),
    path.join(ROOT, 'llms/en.json')
  ]
  const offenders = []
  for (const file of files) {
    for (const [where, text] of strings(JSON.parse(fs.readFileSync(file, 'utf8')), path.relative(ROOT, file))) {
      if (PLAIN_CLAIMS.test(text)) offenders.push(`${where}: ${text.slice(0, 120)}`)
    }
  }
  assert.deepEqual(offenders, [])
})
