import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

/**
 * The form of every skill the package ships: a frontmatter that names it and says when to load it, a body that
 * stays short, no pilot or other framework named, and references that resolve. What a skill teaches is run by the
 * recipe tests under `tests/behavior`; this spec only guards the shape.
 */

const SKILLS_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'skills')

/**
 * Every skill the package is meant to ship. A skill may be missing from the folder while another branch is
 * still writing it, so a reference to one of these is never dead; a reference to anything else that looks like a
 * skill is.
 */
const KNOWN_SKILLS = [
  'stone-js',
  'stone-js-adapters',
  'stone-js-auth',
  'stone-js-build-and-cli',
  'stone-js-common-errors',
  'stone-js-config',
  'stone-js-faas',
  'stone-js-handlers-and-events',
  'stone-js-i18n',
  'stone-js-mobile',
  'stone-js-modules',
  'stone-js-react',
  'stone-js-routing',
  'stone-js-testing',
  'stone-js-validation-and-errors'
]

/** Words that name something other than Stone.js: a skill is about Stone.js and nothing else. */
const NEVER_NAMED = /\b(noowow|express\.js|expressjs|nestjs|nest\.js|fastify|koa|laravel|django|rails|spring boot|next\.js|nuxt|remix|serverless framework)\b/i

interface Frontmatter { name?: string, description?: string, keys: string[] }

function parseFrontmatter (text: string): { frontmatter: Frontmatter, body: string } | undefined {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text)
  if (match === null) { return undefined }

  const frontmatter: Frontmatter = { keys: [] }

  for (const line of match[1].split('\n')) {
    const entry = /^([a-z-]+):[ \t]*(.*)$/.exec(line)
    if (entry === null) { continue }
    const value = entry[2].replace(/^(["'])(.*)\1$/, '$2')
    frontmatter.keys.push(entry[1])
    if (entry[1] === 'name') { frontmatter.name = value }
    if (entry[1] === 'description') { frontmatter.description = value }
  }

  return { frontmatter, body: match[2] }
}

/** The text of a document outside its fenced code blocks. */
const prose = (text: string): string => text.replace(/^```[\s\S]*?^```[ \t]*$/gm, '')

/**
 * The skills this branch writes. The others (`stone-js`, `stone-js-routing`) are rewritten on another branch, whose own
 * form spec checks every skill: until it lands they keep the old shape and would fail the rules below.
 */
const OWNED = [
  'stone-js-adapters',
  'stone-js-faas',
  'stone-js-i18n',
  'stone-js-mobile',
  'stone-js-modules',
  'stone-js-react'
]

/** The skill folders that exist right now. */
const skills = readdirSync(SKILLS_ROOT, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && existsSync(join(SKILLS_ROOT, entry.name, 'SKILL.md')))
  .map((entry) => entry.name)
  .sort()

/** `SKILL.md` and `references/*.md` of a skill, as `[path relative to the skill, text]`. */
function documentsOf (skill: string): Array<[string, string]> {
  const root = join(SKILLS_ROOT, skill)
  const documents: Array<[string, string]> = [['SKILL.md', readFileSync(join(root, 'SKILL.md'), 'utf8')]]
  const references = join(root, 'references')

  if (existsSync(references)) {
    for (const entry of readdirSync(references).filter((name) => name.endsWith('.md')).sort()) {
      documents.push([`references/${entry}`, readFileSync(join(references, entry), 'utf8')])
    }
  }

  return documents
}

describe('the skills folder', () => {
  it('ships skills', () => {
    expect(skills.length).toBeGreaterThan(0)
  })

  it('has no folder without a SKILL.md', () => {
    const folders = readdirSync(SKILLS_ROOT, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
    expect(folders.filter((name) => !existsSync(join(SKILLS_ROOT, name, 'SKILL.md')))).toEqual([])
  })

  it('only names skills the package knows about', () => {
    expect(skills.filter((name) => !KNOWN_SKILLS.includes(name))).toEqual([])
  })

  it('has every skill this branch writes', () => {
    expect(OWNED.filter((name) => !skills.includes(name))).toEqual([])
  })
})

describe.each(skills.filter((name) => OWNED.includes(name)))('the skill %s', (skill) => {
  const documents = documentsOf(skill)
  const [, text] = documents[0]
  const parsed = parseFrontmatter(text)

  it('has a frontmatter with a name and a description, and nothing else', () => {
    expect(parsed).toBeDefined()
    expect(parsed?.frontmatter.keys).toEqual(['name', 'description'])
  })

  it('is named after its folder, in lowercase and hyphens', () => {
    expect(parsed?.frontmatter.name).toBe(skill)
    expect(skill).toMatch(/^[a-z][a-z0-9-]*$/)
  })

  it('describes what it does and when to load it, in the third person', () => {
    const description = parsed?.frontmatter.description ?? ''
    expect(description.length).toBeGreaterThanOrEqual(40)
    expect(description.length).toBeLessThanOrEqual(1024)
    expect(description).toMatch(/\bwhen\b/i)
    expect(description).not.toMatch(/\b(I|me|my|you|your|we|our)\b/)
    expect(description).not.toMatch(/^(Use|Load|Read|Apply|Call)\b/)
  })

  it('keeps its body within 400 lines, the rest in references/', () => {
    expect((parsed?.body ?? '').split('\n').length).toBeLessThanOrEqual(400)
    for (const [path, document] of documents.slice(1)) {
      expect(document.split('\n').length, path).toBeLessThanOrEqual(400)
    }
  })

  it.each(documents)('has no em dash, no other framework and no pilot name in %s', (_path, document) => {
    expect(document).not.toContain('\u2014')
    expect(document).not.toMatch(NEVER_NAMED)
    expect(document).not.toMatch(/\b(vault|REVUE-|PLAN-1\.0)\b/)
  })

  it.each(documents)('never says TypeScript without JavaScript in %s', (_path, document) => {
    const alone = prose(document).split('\n').filter((line) => line.includes('TypeScript') && !line.includes('JavaScript'))
    expect(alone).toEqual([])
  })

  it('points only to references/ files that exist', () => {
    const missing = [...text.matchAll(/references\/([\w.-]+\.md)/g)]
      .map((match) => match[1])
      .filter((file) => !existsSync(join(SKILLS_ROOT, skill, 'references', file)))
    expect(missing).toEqual([])
  })

  it('points only to skills that exist or are known to be coming', () => {
    // Any backticked token shaped like a skill name, in prose and in tables, is a reference to a skill.
    const referenced = documents.flatMap(([, document]) => [...prose(document).matchAll(/`(stone-js(?:-[a-z]+)*)`/g)])
      .map((match) => match[1])
    expect(referenced.filter((name) => !KNOWN_SKILLS.includes(name))).toEqual([])
  })

  it('never links to a skill folder that is not there', () => {
    const links = documents.flatMap(([, document]) => [...document.matchAll(/\]\((\.\.?\/[^)\s]*)\)/g)]).map((match) => match[1])
    const dead = links.filter((link) => !existsSync(join(SKILLS_ROOT, skill, link)) && !existsSync(join(SKILLS_ROOT, link)))
    expect(dead).toEqual([])
  })
})
