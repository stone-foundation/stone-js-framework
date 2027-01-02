// The referee of the agent files is itself tested the way it is used: a fixture repository in a
// temporary folder, the script run on it as a child process, and one test per rule. Each red case
// breaks exactly one line of a fixture that passes (a helper refuses an edit that does not match
// exactly once), and asserts which rules went red and that no other did, so a rule that starts
// firing on something it should not see is caught as well as one that stops firing.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AGENTS, SKILLS } from './check-agent-files.mjs'

const script = join(dirname(fileURLToPath(import.meta.url)), 'check-agent-files.mjs')
const repositoryRoot = dirname(dirname(script))
const fixtures = []
after(() => { for (const root of fixtures) rmSync(root, { recursive: true, force: true }) })

// Characters a test must be able to write without the test file containing them.
const EM_DASH = String.fromCharCode(0x2014)
const EN_DASH = String.fromCharCode(0x2013)
// Built at run time, so that this file holds neither an address nor a path on a machine.
const OTHER_EMAIL = ['someone', 'example.com'].join('@')
const HOME_PATH = ['', 'Users', 'somebody', 'work'].join('/')

function write (root, file, content) {
  mkdirSync(dirname(join(root, file)), { recursive: true })
  writeFileSync(join(root, file), content)
}

/** Replaces `from` by `to` in a file, and fails the test unless `from` occurs exactly once. */
function edit (root, file, from, to) {
  const text = readFileSync(join(root, file), 'utf8')
  assert.equal(text.split(from).length, 2, `the fixture must contain ${JSON.stringify(from)} exactly once in ${file}`)
  writeFileSync(join(root, file), text.replace(from, () => to))
}

const skillLine = (name) => `- \`.claude/skills/${name}/SKILL.md\`: use it when the work is "${name}" and you want the exact steps.`

const agentsMd = () => `# AGENTS.md

This is a fixture. Security reports go to security@stonejs.dev. Generate an app with \`npx -y @stone-js/create@0.9.0 app\`.

## Repository map

| Directory | Package or role |
|---|---|
| \`stone-js\` | \`@stone-js/create\`, the scaffolder |
| \`stone-js-core\` | \`@stone-js/core\`, the kernel |
| \`stone-js-website\` | the website (private) |
| \`api\` | the checked-in API surface |
| \`scripts\` | repository scripts |
| \`.changeset\` | changesets |
| \`.github\` | CI |

## Commands

- \`pnpm install\` installs everything.
- \`pnpm run build\` builds, and \`pnpm test\` tests.
- \`pnpm run api:check && pnpm run check:agents\` verify the surface and these files.
- \`pnpm --filter @stone-js/core test\` tests one package, \`pnpm -r run build\` builds all of them.
- \`pnpm exec changeset status\` reads the changesets, and \`pnpm changeset\` writes one.

\`\`\`bash
pnpm install       # install
pnpm run verify    # everything
\`\`\`

The report is \`api/<pkg>.api.txt\`, the build output is \`stone-js-core/dist/index.js\`, the tests are \`scripts/*.test.mjs\`.

## Skills and agents

${SKILLS.map(skillLine).join('\n')}
${AGENTS.map((name) => `- \`.claude/agents/${name}.md\`: use it when you want a second reader that did not write the change.`).join('\n')}

## Rules that hold

- The API surface is the checked-in list: \`pnpm run api:check\` fails when it drifts.
- Changesets declare patch: the Governance job in \`.github/workflows/pr-checks.yml\` fails otherwise.

## Rules that are conventions

- Branch names are short and say what the change is.
`

const skillMd = (name, description) => `---
name: ${name}
description: ${description}
---

# ${name}

Run \`pnpm run build\`, then look at \`.github/workflows/ci.yml\`.
`

/** A repository that passes every rule. */
function fixture () {
  const root = mkdtempSync(join(tmpdir(), 'agent-files-'))
  fixtures.push(root)

  const scripts = { build: 'x', test: 'x', verify: 'x', 'api:check': 'x', 'check:agents': 'x', 'test:scripts': 'x', changeset: 'changeset' }
  write(root, 'package.json', JSON.stringify({ name: 'monorepo', private: true, scripts }))
  for (const dir of ['stone-js', 'stone-js-core', 'stone-js-website']) write(root, `${dir}/package.json`, '{}')
  mkdirSync(join(root, 'stone-js-scratch'))
  for (const dir of ['api', 'scripts', '.changeset']) write(root, `${dir}/.gitkeep`, '')
  write(root, '.github/workflows/ci.yml', 'name: CI\n')
  write(root, '.github/workflows/pr-checks.yml', 'name: PR checks\n')
  write(root, 'CONTRIBUTING.md', '# Contributing\n')
  write(root, 'MONOREPO.md', '# Monorepo\n')
  write(root, 'AGENTS.md', agentsMd())
  write(root, 'CLAUDE.md', '@AGENTS.md\n\nClaude Code reads the file above.\n')
  write(root, '.claude/agents/reviewer.md', '---\nname: reviewer\ndescription: "Use it to review a diff: it reads, runs the checks, and changes nothing."\ntools: Read, Grep, Glob, Bash\n---\n\nReview.\n')
  SKILLS.forEach((name, index) => {
    // One skill with a folded description, the form an author reaches for when a line is long.
    const description = index === 0 ? '>-\n  Use it to fix a bug. The description is folded\n  over two lines.' : `Does the ${name} job and says when to use it.`
    write(root, `.claude/skills/${name}/SKILL.md`, skillMd(name, description))
  })
  return root
}

/** Runs the script; `rules` is the rule of each FAIL line, in order. */
function run (root, ...args) {
  const result = spawnSync(process.execPath, [script, ...(args.length > 0 ? args : [root])], { encoding: 'utf8' })
  const output = `${result.stdout}${result.stderr}`
  const lines = output.split('\n').filter((line) => line.startsWith('FAIL '))
  return { status: result.status, output, lines, rules: lines.map((line) => /^FAIL \[([^\]]+)\]/.exec(line)?.[1]) }
}

/** The one failing rule a broken fixture must show, with the text that names the culprit. */
function assertRed (root, rule, mention) {
  const result = run(root)
  assert.equal(result.status, 1, result.output)
  assert.ok(result.rules.length > 0 && result.rules.every((found) => found === rule), `expected only ${rule}, got:\n${result.lines.join('\n')}`)
  assert.ok(result.lines.some((line) => line.includes(mention)), `expected a line mentioning ${JSON.stringify(mention)}, got:\n${result.lines.join('\n')}`)
  return result
}

test('the fixture the other tests break passes, and the script says so', () => {
  const result = run(fixture())
  assert.equal(result.status, 0, result.output)
  assert.deepEqual(result.lines, [])
  assert.match(result.output, /^ok: /m)
})

test('the contract names six skills and one reviewer', () => {
  assert.equal(SKILLS.length, 6)
  assert.deepEqual(AGENTS, ['reviewer'])
})

test('with no argument it checks the repository the script lives in', () => {
  const elsewhere = mkdtempSync(join(tmpdir(), 'agent-files-cwd-'))
  fixtures.push(elsewhere)
  const result = spawnSync(process.execPath, [script], { encoding: 'utf8', cwd: elsewhere })
  assert.ok(`${result.stdout}`.includes(`check-agent-files: ${repositoryRoot}`), result.stdout)
})

test('a root that is not a directory fails', () => {
  const result = run(null, join(tmpdir(), 'agent-files-no-such-root'))
  assert.equal(result.status, 1)
  assert.deepEqual(result.rules, ['root'])
})

test('required-file: a file the contract names is missing', () => {
  const root = fixture()
  rmSync(join(root, 'CONTRIBUTING.md'))
  assertRed(root, 'required-file', 'CONTRIBUTING.md')
})

test('required-file: without AGENTS.md there is one failure, not a cascade', () => {
  const root = fixture()
  rmSync(join(root, 'AGENTS.md'))
  const result = assertRed(root, 'required-file', 'AGENTS.md')
  assert.equal(result.lines.length, 1)
})

test('required-file: a skill of the contract is missing', () => {
  const root = fixture()
  rmSync(join(root, '.claude/skills/contrib-verify-before-done'), { recursive: true })
  edit(root, 'AGENTS.md', `${skillLine('contrib-verify-before-done')}\n`, '')
  assertRed(root, 'required-file', 'contrib-verify-before-done')
})

test('root-manifest: without a root package.json no script can be read', () => {
  const root = fixture()
  rmSync(join(root, 'package.json'))
  assertRed(root, 'root-manifest', 'package.json')
})

test('heading: a required heading is renamed', () => {
  const root = fixture()
  edit(root, 'AGENTS.md', '## Commands\n', '## Commands and such\n')
  assertRed(root, 'heading', '"## Commands"')
})

test('heading: a heading inside a fenced block does not count', () => {
  const root = fixture()
  edit(root, 'AGENTS.md', '## Rules that are conventions\n\n- Branch names are short and say what the change is.\n', '```\n## Rules that are conventions\n\n- Branch names are short and say what the change is.\n```\n')
  assertRed(root, 'heading', '"## Rules that are conventions"')
})

test('map: a package directory has no row', () => {
  const root = fixture()
  edit(root, 'AGENTS.md', '| `stone-js-website` | the website (private) |\n', '')
  assertRed(root, 'map', 'stone-js-website')
})

test('map: a folder the contract fixes has no row', () => {
  const root = fixture()
  edit(root, 'AGENTS.md', '| `.changeset` | changesets |\n', '')
  assertRed(root, 'map', '.changeset')
})

test('map: a new package directory appears on disk and the map does not follow', () => {
  const root = fixture()
  write(root, 'stone-js-newcomer/package.json', '{}')
  assertRed(root, 'map', 'stone-js-newcomer')
})

test('map: a directory without a package.json is not required', () => {
  // `stone-js-scratch` is in every fixture and has no row; the good fixture passing is the proof.
  assert.equal(run(fixture()).status, 0)
})

test('map: a row names a directory that does not exist', () => {
  const root = fixture()
  edit(root, 'AGENTS.md', '| `.github` | CI |\n', '| `.github` | CI |\n| `stone-js-ghost` | nothing |\n')
  assertRed(root, 'map', 'stone-js-ghost')
})

test('map: a row whose first column is not a directory in backticks', () => {
  const root = fixture()
  edit(root, 'AGENTS.md', '| `stone-js-core` | `@stone-js/core`, the kernel |', '| stone-js-core | `@stone-js/core`, the kernel |')
  assertRed(root, 'map', 'backticks')
})

test('script: a command names a root script that does not exist', () => {
  const root = fixture()
  edit(root, 'AGENTS.md', '`pnpm run api:check && pnpm run check:agents`', '`pnpm run api:check && pnpm run check:agent`')
  assertRed(root, 'script', 'check:agent')
})

test('script: the short form `pnpm <x>` is read too, and so is a fenced block', () => {
  const root = fixture()
  edit(root, 'AGENTS.md', '`pnpm test` tests', '`pnpm tset` tests')
  assertRed(root, 'script', 'tset')
  const fenced = fixture()
  edit(fenced, 'AGENTS.md', 'pnpm run verify    # everything', 'pnpm run verfy    # everything')
  assertRed(fenced, 'script', 'verfy')
})

test('script: a skill is read as well as AGENTS.md', () => {
  const root = fixture()
  edit(root, '.claude/skills/contrib-fix-a-bug/SKILL.md', 'Run `pnpm run build`', 'Run `pnpm run biuld`')
  assertRed(root, 'script', 'biuld')
})

test('claude-import: CLAUDE.md does not start with @AGENTS.md', () => {
  const root = fixture()
  edit(root, 'CLAUDE.md', '@AGENTS.md\n', 'Read AGENTS.md\n')
  assertRed(root, 'claude-import', '@AGENTS.md')
})

test('front-matter: a skill has no front matter', () => {
  const root = fixture()
  const file = '.claude/skills/contrib-add-a-package/SKILL.md'
  writeFileSync(join(root, file), `# A title before the front matter\n${readFileSync(join(root, file), 'utf8')}`)
  assertRed(root, 'front-matter', 'no front matter')
})

test('front-matter: the name is not the directory name', () => {
  const root = fixture()
  edit(root, '.claude/skills/contrib-fix-a-bug/SKILL.md', 'name: contrib-fix-a-bug', 'name: contrib-fix-bug')
  assertRed(root, 'front-matter', 'name: contrib-fix-a-bug')
})

test('front-matter: the name of an agent is not its file name', () => {
  const root = fixture()
  edit(root, '.claude/agents/reviewer.md', 'name: reviewer', 'name: critic')
  assertRed(root, 'front-matter', 'name: reviewer')
})

test('front-matter: the description is empty', () => {
  const root = fixture()
  edit(root, '.claude/skills/contrib-write-a-changeset/SKILL.md', 'description: Does the contrib-write-a-changeset job and says when to use it.', 'description:')
  assertRed(root, 'front-matter', 'no description')
})

test('front-matter: a folded description that is empty is empty', () => {
  const root = fixture()
  edit(root, '.claude/skills/contrib-fix-a-bug/SKILL.md', 'description: >-\n  Use it to fix a bug. The description is folded\n  over two lines.', 'description: >-')
  assertRed(root, 'front-matter', 'no description')
})

test('reviewer-read-only: the reviewer is given a tool that writes', () => {
  const root = fixture()
  edit(root, '.claude/agents/reviewer.md', 'tools: Read, Grep, Glob, Bash', 'tools: Read, Grep, Glob, Bash, Write')
  assertRed(root, 'reviewer-read-only', 'Write')
})

test('skill-file: a skill directory has no SKILL.md', () => {
  const root = fixture()
  mkdirSync(join(root, '.claude/skills/contrib-empty'))
  assertRed(root, 'skill-file', 'contrib-empty')
})

test('listing: a skill exists and is not listed', () => {
  const root = fixture()
  edit(root, 'AGENTS.md', `${skillLine('contrib-fix-a-bug')}\n`, '')
  assertRed(root, 'listing', '.claude/skills/contrib-fix-a-bug/SKILL.md')
})

test('listing: an extra skill on disk must be listed too', () => {
  const root = fixture()
  write(root, '.claude/skills/contrib-extra/SKILL.md', skillMd('contrib-extra', 'Extra.'))
  assertRed(root, 'listing', '.claude/skills/contrib-extra/SKILL.md')
})

test('listing: the agent is not listed', () => {
  const root = fixture()
  edit(root, 'AGENTS.md', '- `.claude/agents/reviewer.md`: use it when you want a second reader that did not write the change.\n', '')
  assertRed(root, 'listing', '.claude/agents/reviewer.md')
})

test('listing: a listed path does not exist', () => {
  const root = fixture()
  edit(root, 'AGENTS.md', `${skillLine('contrib-fix-a-bug')}\n`, `${skillLine('contrib-fix-a-bug')}\n- \`.claude/skills/contrib-ghost/SKILL.md\`: use it when a skill that is gone is needed.\n`)
  assertRed(root, 'listing', 'contrib-ghost')
})

test('listing: an entry says nothing about when to use it', () => {
  const root = fixture()
  edit(root, 'AGENTS.md', '- `.claude/agents/reviewer.md`: use it when you want a second reader that did not write the change.', '- `.claude/agents/reviewer.md`')
  assertRed(root, 'listing', 'when to use it')
})

test('rules: a held rule does not name its check', () => {
  const root = fixture()
  edit(root, 'AGENTS.md', '- Changesets declare patch: the Governance job in `.github/workflows/pr-checks.yml` fails otherwise.', '- Changesets declare patch: the Governance job fails otherwise.')
  assertRed(root, 'rules', 'name the check')
})

test('rules: a held rule that runs on to a second line still counts its check', () => {
  const root = fixture()
  edit(root, 'AGENTS.md', '- Changesets declare patch: the Governance job in `.github/workflows/pr-checks.yml` fails otherwise.', '- Changesets declare patch: the Governance job\n  in `.github/workflows/pr-checks.yml` fails otherwise.')
  assert.equal(run(root).status, 0)
})

test('rules: the list of held rules is empty', () => {
  const root = fixture()
  edit(root, 'AGENTS.md', '- The API surface is the checked-in list: `pnpm run api:check` fails when it drifts.\n- Changesets declare patch: the Governance job in `.github/workflows/pr-checks.yml` fails otherwise.\n', '')
  assertRed(root, 'rules', 'lists no rule')
})

test('rules: the list of conventions is empty', () => {
  const root = fixture()
  edit(root, 'AGENTS.md', '- Branch names are short and say what the change is.\n', '')
  assertRed(root, 'rules', 'conventions lists no rule')
})

test('path: a path in backticks points at a file that moved', () => {
  const root = fixture()
  edit(root, 'AGENTS.md', 'the Governance job in `.github/workflows/pr-checks.yml`', 'the Governance job in `.github/workflows/pr-check.yml`')
  assertRed(root, 'path', '.github/workflows/pr-check.yml')
})

test('path: a path in a skill is read too, with a line number after it', () => {
  const root = fixture()
  edit(root, '.claude/skills/contrib-fix-a-bug/SKILL.md', '`.github/workflows/ci.yml`', '`.github/workflows/gone.yml:12`')
  assertRed(root, 'path', '.github/workflows/gone.yml')
})

test('path: a placeholder, a glob and a generated folder are not read (the good fixture names all three)', () => {
  const text = readFileSync(join(fixture(), 'AGENTS.md'), 'utf8')
  assert.ok(text.includes('`api/<pkg>.api.txt`') && text.includes('`scripts/*.test.mjs`') && text.includes('`stone-js-core/dist/index.js`'))
})

test('hygiene: a long dash, of either length', () => {
  const emDash = fixture()
  edit(emDash, '.claude/skills/contrib-fix-a-bug/SKILL.md', '# contrib-fix-a-bug\n', `# contrib-fix-a-bug ${EM_DASH} a title\n`)
  assertRed(emDash, 'hygiene', 'long dash')
  const enDash = fixture()
  edit(enDash, 'AGENTS.md', 'This is a fixture.', `This is a fixture ${EN_DASH} really.`)
  assertRed(enDash, 'hygiene', 'long dash')
})

test('hygiene: an email address other than the security contact', () => {
  const root = fixture()
  edit(root, 'AGENTS.md', 'This is a fixture.', `This is a fixture. Write to ${OTHER_EMAIL}.`)
  assertRed(root, 'hygiene', OTHER_EMAIL)
})

test('hygiene: the security contact and a version range are not emails (the good fixture has both)', () => {
  const text = readFileSync(join(fixture(), 'AGENTS.md'), 'utf8')
  assert.ok(text.includes('security@stonejs.dev') && text.includes('@stone-js/create@0.9.0'))
})

test('hygiene: a path on somebody\'s machine', () => {
  const root = fixture()
  edit(root, '.claude/agents/reviewer.md', '\nReview.\n', `\nReview the clone in ${HOME_PATH}.\n`)
  assertRed(root, 'hygiene', 'home-folder path')
})

test('hygiene: the files of .claude/ are scanned, whatever they are, but not a local settings file', () => {
  const root = fixture()
  write(root, '.claude/settings.local.json', `{ "cwd": "${HOME_PATH}" }\n`)
  assert.equal(run(root).status, 0)
  write(root, '.claude/settings.json', `{ "cwd": "${HOME_PATH}" }\n`)
  assertRed(root, 'hygiene', '.claude/settings.json')
})

test('every failure is one line, with the rule, the file and the line, and every failure is reported', () => {
  const root = fixture()
  edit(root, 'CLAUDE.md', '@AGENTS.md\n', 'Read AGENTS.md\n')
  edit(root, 'AGENTS.md', '`pnpm run api:check && pnpm run check:agents`', '`pnpm run api:check && pnpm run check:agent`')
  rmSync(join(root, 'MONOREPO.md'))
  const result = run(root)
  assert.equal(result.status, 1)
  assert.deepEqual(result.rules.sort(), ['claude-import', 'required-file', 'script'])
  assert.match(result.lines.find((line) => line.includes('[script]')), /^FAIL \[script\] AGENTS\.md:\d+: /)
  assert.match(result.lines.find((line) => line.includes('[required-file]')), /^FAIL \[required-file\] MONOREPO\.md: /)
})
