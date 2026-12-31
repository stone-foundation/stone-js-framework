// Fails when a word is written in the code instead of a catalog.
//
// The site keeps all of its words in i18n catalogs (app/**/i18n/<locale>/*.json for the interface, content/** for
// long-form), so that a language is added by adding files, never by editing components. This check reads the layers
// that must stay free of copy (components, views, pages, layouts, services, hooks, data) and reports:
//   - text between JSX tags;
//   - a copy attribute (title, alt, aria-label, placeholder, ...) given a literal;
//   - a copy property (title, description, label, desc, blurb, eyebrow, ...) given a literal.
// Code is not copy: text inside <code>, <pre>, <kbd>, and identifiers, paths, class names, urls are fine. A literal that
// is genuinely not a word to translate can carry `copy-ok` in a comment on its line or the line above.
//
// usage: node scripts/check-copy.mjs [dir-or-file ...]
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'

const ROOT = new URL('..', import.meta.url).pathname
const DEFAULT_ROOTS = ['app/components', 'app/views', 'app/pages', 'app/layouts', 'app/services', 'app/hooks', 'app/data']
const COPY_ATTRS = new Set(['title', 'alt', 'aria-label', 'aria-description', 'aria-roledescription', 'placeholder', 'label', 'description', 'caption', 'summary'])
const COPY_PROPS = new Set(['title', 'description', 'label', 'desc', 'blurb', 'eyebrow', 'lede', 'lead', 'summary', 'caption', 'excerpt', 'heading', 'tagline', 'subtitle', 'text'])
const CODE_TAGS = new Set(['code', 'pre', 'kbd', 'samp', 'style', 'script'])
const HAS_WORD = /[A-Za-z\u00C0-\u024F]{2,}/

const files = []
const walk = (p) => {
  const st = statSync(p)
  if (st.isDirectory()) { for (const e of readdirSync(p)) if (e !== 'node_modules' && !e.startsWith('.')) walk(join(p, e)) } else if (/\.(tsx?|jsx?)$/.test(p) && !/\.d\.ts$/.test(p)) files.push(p)
}
for (const r of (process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT_ROOTS)) { try { walk(join(ROOT, r)) } catch { /* a layer that does not exist yet */ } }

const findings = []
for (const file of files) {
  const text = readFileSync(file, 'utf8')
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const lines = text.split('\n')
  const ok = (pos) => { const l = sf.getLineAndCharacterOfPosition(pos).line; return /copy-ok/.test(lines[l] ?? '') || /copy-ok/.test(lines[l - 1] ?? '') }
  const report = (node, kind, value) => {
    if (ok(node.getStart(sf))) return
    findings.push(`${relative(ROOT, file)}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}  ${kind}  ${JSON.stringify(value.trim().replace(/\s+/g, ' ').slice(0, 70))}`)
  }
  const inCodeTag = (node) => { for (let n = node.parent; n; n = n.parent) { if (ts.isJsxElement(n) && CODE_TAGS.has(n.openingElement.tagName.getText(sf))) return true } return false }
  const literalText = (n) => (n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n))) ? n.text : undefined
  const visit = (node) => {
    if (ts.isJsxText(node) && HAS_WORD.test(node.text) && !inCodeTag(node)) report(node, 'text', node.text)
    if (ts.isJsxExpression(node) && node.parent && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) {
      const v = literalText(node.expression); if (v !== undefined && HAS_WORD.test(v) && !inCodeTag(node)) report(node, 'text', v)
    }
    if (ts.isJsxAttribute(node) && COPY_ATTRS.has(node.name.getText(sf))) {
      const init = node.initializer
      const v = init && ts.isStringLiteral(init) ? init.text : init && ts.isJsxExpression(init) ? literalText(init.expression) : undefined
      if (v !== undefined && HAS_WORD.test(v)) report(node, `attr ${node.name.getText(sf)}`, v)
    }
    if (ts.isPropertyAssignment(node) && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) && COPY_PROPS.has(node.name.text)) {
      const v = literalText(node.initializer); if (v !== undefined && HAS_WORD.test(v)) report(node, `prop ${node.name.text}`, v)
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
}

if (findings.length > 0) {
  console.error(`check-copy: ${findings.length} literal(s) that belong in a catalog\n` + findings.map((f) => '  ' + f).join('\n'))
  console.error('\nMove the words to the feature catalog (app/**/i18n/<locale>/<ns>.json) and read them with useT(). A literal that is not a word to translate: add `copy-ok` in a comment on its line.')
  process.exit(1)
}
console.log(`check-copy: ${files.length} files, no copy in code`)
