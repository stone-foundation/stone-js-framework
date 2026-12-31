import { join } from 'node:path'
import { discoverSkills } from '../../src/assistants/skills'
import { cleanup, makeTemp, PACKAGE_SKILLS, shippedSkills, tree, writeFiles } from './support'
import { symlinkSync } from 'node:fs'

afterEach(cleanup)

describe('the skills this package ships', () => {
  const { skills, problems } = discoverSkills(PACKAGE_SKILLS)

  it('are all installable: every folder with a SKILL.md is a valid skill', () => {
    expect(problems).toEqual([])
    expect(skills.map((skill) => skill.name)).toEqual(shippedSkills().filter((name) => tree(join(PACKAGE_SKILLS, name))['SKILL.md'] !== undefined))
  })

  it('satisfy what the assistants require of a skill: a lowercase name equal to the folder, and a description they can read', () => {
    for (const skill of skills) {
      expect(skill.name, skill.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      expect(skill.name.length).toBeLessThanOrEqual(64)
      // Read on one line, within the 1024 characters VS Code accepts.
      expect(skill.description, skill.name).toBeDefined()
      expect((skill.description as string).length, skill.name).toBeLessThanOrEqual(1024)
      expect(skill.files.map((file) => file.path)).toContain('SKILL.md')
    }
  })
})

describe('discovering skills', () => {
  it('reads a description in quotes, and ignores one written as a block', () => {
    const dir = makeTemp()
    writeFiles(dir, {
      'quoted/SKILL.md': '---\nname: quoted\ndescription: "Use when quoted."\n---\n',
      'folded/SKILL.md': '---\nname: folded\ndescription: >\n  Use when folded.\n---\n',
      'empty/SKILL.md': '---\nname: empty\ndescription:\n---\n',
      'nofront/SKILL.md': 'no front matter'
    })

    const { skills, problems } = discoverSkills(dir)

    expect(skills.find((skill) => skill.name === 'quoted')?.description).toBe('Use when quoted.')
    expect(skills.find((skill) => skill.name === 'folded')?.description).toBeUndefined()
    expect(skills.find((skill) => skill.name === 'empty')?.description).toBeUndefined()
    expect(problems).toEqual([{ name: 'nofront', reason: 'the name in SKILL.md (none) must match the folder name' }])
  })

  it('leaves out a folder whose name is not a valid skill name, and one whose SKILL.md names another skill', () => {
    const dir = makeTemp()
    writeFiles(dir, {
      'Upper/SKILL.md': '---\nname: Upper\ndescription: x\n---\n',
      [`${'a'.repeat(65)}/SKILL.md`]: `---\nname: ${'a'.repeat(65)}\ndescription: x\n---\n`,
      'other/SKILL.md': '---\nname: someone-else\ndescription: x\n---\n',
      'ok/SKILL.md': '---\nname: ok\ndescription: x\n---\n'
    })

    const { skills, problems } = discoverSkills(dir)

    expect(skills.map((skill) => skill.name)).toEqual(['ok'])
    expect(problems.map((problem) => problem.name).sort()).toEqual(['Upper', 'a'.repeat(65), 'other'])
  })

  it('does not follow links, skips the files that are not skill content, and reports what it left out', () => {
    const dir = makeTemp()
    const outside = makeTemp()
    writeFiles(dir, { 'demo/SKILL.md': '---\nname: demo\ndescription: x\n---\n', 'demo/.DS_Store': 'junk', 'demo/.stone-js-install.json': '{}', 'demo/references/a.md': 'a', 'README.md': 'not a folder' })
    writeFiles(outside, { 'secret.md': 'secret' })
    symlinkSync(outside, join(dir, 'demo/linked-folder'))
    symlinkSync(join(outside, 'secret.md'), join(dir, 'demo/linked.md'))

    const { skills } = discoverSkills(dir)

    expect(skills[0].files.map((file) => file.path)).toEqual(['SKILL.md', 'references/a.md'].sort())
    expect(skills[0].notes).toEqual(['linked-folder is a symlink and was not copied', 'linked.md is a symlink and was not copied'])
  })

  it('reports a skills folder that does not exist instead of failing', () => {
    expect(discoverSkills(join(makeTemp(), 'missing'))).toMatchObject({ skills: [], problems: [{ name: '' }] })
  })
})
