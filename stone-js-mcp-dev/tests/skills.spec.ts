import { join } from 'node:path'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { SKILLS_ROOT, skillDocuments, skillNames } from './skillRecipeHarness'

/**
 * Every skill the package is meant to ship. A skill may be missing from the folder while another
 * branch is still writing it, so a reference to one of these is never dead; a reference to anything
 * else that looks like a skill is.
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
  'stone-js-review',
  'stone-js-routing',
  'stone-js-spec-driven',
  'stone-js-spec-writing',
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
function prose (text: string): string {
  return text.replace(/^```[\s\S]*?^```[ \t]*$/gm, '')
}

const skills = skillNames()

describe('the skills folder', () => {
  it('ships skills', () => {
    expect(skills.length).toBeGreaterThan(0)
  })

  it('has no folder without a SKILL.md, and no skill the index forgets', () => {
    const folders = readdirSync(SKILLS_ROOT, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name)
    expect(folders.filter(name => !existsSync(join(SKILLS_ROOT, name, 'SKILL.md')))).toEqual([])

    const index = readFileSync(join(SKILLS_ROOT, 'README.md'), 'utf8')
    expect(skills.filter(name => !index.includes(`\`${name}\``))).toEqual([])
  })

  it('only names skills the package knows about', () => {
    expect(skills.filter(name => !KNOWN_SKILLS.includes(name))).toEqual([])
  })
})

describe.each(skills)('the skill %s', (skill) => {
  const documents = skillDocuments(skill)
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
    const alone = prose(document).split('\n').filter(line => /TypeScript/.test(line) && !/JavaScript/.test(line))
    expect(alone).toEqual([])
  })

  it('points only to references/ files that exist', () => {
    const missing = [...text.matchAll(/references\/([\w.-]+\.md)/g)]
      .map(match => match[1])
      .filter(file => !existsSync(join(SKILLS_ROOT, skill, 'references', file)))
    expect(missing).toEqual([])
  })

  it('points only to skills that exist or are known to be coming', () => {
    // Any backticked token shaped like a skill name, in prose and in tables, is a reference to a skill.
    const referenced = documents.flatMap(([, document]) => [...prose(document).matchAll(/`(stone-js(?:-[a-z]+)*)`/g)])
      .map(match => match[1])
    expect(referenced.filter(name => !KNOWN_SKILLS.includes(name))).toEqual([])
  })

  it('never links to a skill folder that is not there', () => {
    const links = documents.flatMap(([, document]) => [...document.matchAll(/\]\((\.\.?\/[^)\s]*)\)/g)]).map(match => match[1])
    const dead = links.filter(link => !existsSync(join(SKILLS_ROOT, skill, link)) && !existsSync(join(SKILLS_ROOT, link)))
    expect(dead).toEqual([])
  })
})
