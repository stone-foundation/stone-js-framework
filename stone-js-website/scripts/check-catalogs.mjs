// Keeps the catalogs and the code that reads them honest.
//
//   1. Every key the code reads exists in the default locale (a literal key is looked up in the namespaces the file binds
//      with useT / translateFor / <Tx ns>; a key built from a template, such as `tiers.${id}.title`, must match at least
//      one existing key).
//   2. Every other locale has exactly the files and keys of the default locale: nothing missing, nothing left over.
//   3. Keys nobody reads are reported (they do not fail the check: a key may be read through a list or an object).
//
// Catalogs: app/**/i18n/<locale>/<namespace>.json (the interface). Long-form content has its own check (check-content.mjs).
// usage: node scripts/check-catalogs.mjs [--default en] [--unused]
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname
const args = process.argv.slice(2)
const DEFAULT = args.includes('--default') ? args[args.indexOf('--default') + 1] : 'en'
const SHOW_UNUSED = args.includes('--unused')

const walk = (dir, out = []) => {
  if (!existsSync(dir)) return out
  for (const e of readdirSync(dir)) {
    if (e === 'node_modules' || e.startsWith('.')) continue
    const p = join(dir, e)
    statSync(p).isDirectory() ? walk(p, out) : out.push(p)
  }
  return out
}

const flatten = (obj, prefix = '', out = new Set()) => {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix === '' ? k : `${prefix}.${k}`
    if (v !== null && typeof v === 'object') { out.add(key); flatten(v, key, out) } else out.add(key)
  }
  return out
}

// ---- catalogs: { locale -> { ns -> { file, keys:Set } } }
const catalogs = {}
const add = (locale, ns, file) => {
  let json
  try { json = JSON.parse(readFileSync(file, 'utf8')) } catch (e) { fail.push(`${relative(ROOT, file)}: not valid JSON (${e.message})`); return }
  ;(catalogs[locale] ??= {})[ns] = { file: relative(ROOT, file), keys: flatten(json) }
}
const fail = []
for (const f of walk(join(ROOT, 'app'))) {
  const m = /[/\\]i18n[/\\]([^/\\]+)[/\\]([^/\\]+)\.json$/.exec(f)
  if (m) add(m[1], m[2], f)
}
// Long-form content (content/<kind>) is made of documents, not keys: scripts/check-content.mjs checks it.
const locales = Object.keys(catalogs)
if (!locales.includes(DEFAULT)) { console.error(`check-catalogs: no catalog for the default locale "${DEFAULT}"`); process.exit(1) }

// ---- 2. parity
for (const loc of locales.filter((l) => l !== DEFAULT)) {
  for (const ns of Object.keys(catalogs[DEFAULT])) {
    const base = catalogs[DEFAULT][ns]; const other = catalogs[loc][ns]
    if (!other) { fail.push(`[${loc}] missing catalog "${ns}" (${base.file})`); continue }
    for (const k of base.keys) if (!other.keys.has(k)) fail.push(`[${loc}] ${ns}: missing key ${k}`)
    for (const k of other.keys) if (!base.keys.has(k)) fail.push(`[${loc}] ${ns}: key ${k} does not exist in ${DEFAULT}`)
  }
  for (const ns of Object.keys(catalogs[loc])) if (!catalogs[DEFAULT][ns]) fail.push(`[${loc}] catalog "${ns}" has no ${DEFAULT} counterpart`)
}

// ---- 1. usage
const used = new Map() // "ns::key" -> true (marks literal use) ; for templates marks every match
// i18next plurals: `count` is read as `count_one`, `count_other`, ... so a key counts as present when its base or a plural form is
const PLURAL = /_(zero|one|two|few|many|other)$/
const keyIn = (ns, key) => { const keys = catalogs[DEFAULT][ns]?.keys; return keys?.has(key) === true || [...(keys ?? [])].some((k) => PLURAL.test(k) && k.replace(PLURAL, '') === key) }
const markTemplate = (nss, tpl) => {
  const re = new RegExp('^' + tpl.split(/\$\{[^}]*\}/).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^.]+') + '(\\..+)?$')
  let hit = false
  for (const ns of nss) for (const k of catalogs[DEFAULT][ns]?.keys ?? []) if (re.test(k)) { used.set(`${ns}::${k}`, true); hit = true }
  return hit
}
const sources = walk(join(ROOT, 'app')).filter((f) => /\.(tsx?|jsx?)$/.test(f) && !/\.d\.ts$/.test(f))
for (const file of sources) {
  // comments and examples in them are not reads; blank them out but keep the line numbers
  const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/^\s*\/\/.*$/gm, '')
  const bound = new Set()
  for (const m of text.matchAll(/(?:useT|translateFor)\s*\(\s*(?:event\s*,\s*)?(\[[^\]]*\]|'[^']*'|"[^"]*"|`[^`]*`)/g)) {
    for (const s of m[1].matchAll(/['"`]([^'"`]+)['"`]/g)) bound.add(s[1])
  }
  // a content view names the entry it reads: export const CONTENT_NS = 'docs.start.anatomy'
  for (const m of text.matchAll(/export\s+const\s+CONTENT_NS\s*=\s*['"]([^'"]+)['"]/g)) bound.add(m[1])
  const rel = relative(ROOT, file)
  const check = (nss, key, line) => {
    if (key.includes('${')) { if (!markTemplate(nss, key)) fail.push(`${rel}:${line}  no key matches the template \`${key}\` in ${[...nss].join(', ')}`); return }
    const ns = [...nss].find((n) => keyIn(n, key))
    if (ns === undefined) fail.push(`${rel}:${line}  key "${key}" not found in ${[...nss].join(', ')} (${DEFAULT})`)
    else { used.set(`${ns}::${key}`, true); for (const k of catalogs[DEFAULT][ns].keys) if (PLURAL.test(k) && k.replace(PLURAL, '') === key) used.set(`${ns}::${k}`, true) }
  }
  const lineOf = (i) => text.slice(0, i).split('\n').length
  // t('key'), t.items('key'), t.object('key'), t.has('key'): only on a translator bound in this file (`const nav = useT('docs-nav')` binds `nav`)
  const names = new Set(['t', ...[...text.matchAll(/\b(\w+)\s*=\s*(?:useT|translateFor)\(/g)].map((x) => x[1])])
  if (bound.size > 0) {
    for (const m of text.matchAll(new RegExp(`\\b(?:${[...names].join('|')})(?:\\.(?:items|object|has))?(?:<[^>()]*>)?\\(\\s*(['"\`])((?:(?!\\1).)+)\\1`, 'g'))) {
      if (m[2].includes(':')) { const [ns, key] = m[2].split(':'); check(new Set([ns]), key, lineOf(m.index)) } else check(bound, m[2], lineOf(m.index))
    }
  }
  // <Tx ns='x' k='key' /> and <Tx ns={['a','b']} k={`key.${n}`} />
  for (const m of text.matchAll(/<Tx\b([^>]*?)\/?>/g)) {
    const nsM = /ns=(?:\{\s*)?(\[[^\]]*\]|'[^']*'|"[^"]*")/.exec(m[1]); const kM = /\bk=(?:\{\s*)?(['"`])((?:(?!\1).)+)\1/.exec(m[1])
    if (!nsM || !kM) continue
    check(new Set([...nsM[1].matchAll(/['"]([^'"]+)['"]/g)].map((x) => x[1])), kM[2], lineOf(m.index))
  }
}

if (fail.length) {
  console.error(`check-catalogs: ${fail.length} problem(s)\n` + fail.slice(0, 80).map((f) => '  ' + f).join('\n') + (fail.length > 80 ? `\n  ... ${fail.length - 80} more` : ''))
  process.exit(1)
}
let total = 0; let unused = []
for (const [ns, { keys }] of Object.entries(catalogs[DEFAULT])) for (const k of keys) {
  total++
  const isParent = [...keys].some((o) => o.startsWith(k + '.'))
  // a list or an object read as a whole (`t.items('items')`) counts for everything inside it
  const viaAncestor = [...used.keys()].some((u) => u.startsWith(`${ns}::`) && k.startsWith(`${u.slice(ns.length + 2)}.`))
  if (!isParent && !viaAncestor && !used.has(`${ns}::${k}`)) unused.push(`${ns}:${k}`)
}
console.log(`check-catalogs: ${Object.keys(catalogs[DEFAULT]).length} catalogs, ${locales.length} locale(s) [${locales.join(', ')}], ${total} keys, every key read exists${locales.length > 1 ? ', locales in parity' : ''}`)
if (unused.length) console.log(`  ${unused.length} key(s) not read by a literal key${SHOW_UNUSED ? ':\n' + unused.map((u) => '    ' + u).join('\n') : ' (--unused to list them; a list or object read counts through its parent)'}`)
