// Replays the commands of a prompt from the npm registry, in an empty folder, the way an assistant would run them.
//
// `check:prompts` proves a prompt statically (it only says things the workspace can do). This is the other half, and it needs the
// network: it proves that what the prompt tells an assistant to run works for a visitor today, on what is published. Run it,
// and have it pass, before a prompt's `since` is set to a version that has just shipped. It is not part of `pnpm check`
// because it needs the registry and takes a few minutes.
//
// What it replays is the commands a prompt names, in order, plus the project the prompt starts from (a prompt that works "in
// my existing app" gets a starter scaffolded first), and it ends with `npm test`. It does not run an assistant: the model's
// own work is not replayed here.
//
//   node scripts/replay-prompts.mjs <id> [--style declarative|imperative] [--assistant claude] [--module validation]
//                                   [--dir <empty folder>] [--keep] [--dry-run]
//
//   node scripts/replay-prompts.mjs start                 # the starter, then npm test
//   node scripts/replay-prompts.mjs start-with-context    # ... plus mcp-dev and `stone mcp --init --claude`
//   node scripts/replay-prompts.mjs add-module --module validation
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? args[i + 1] : fallback
}
const id = args.find((a, i) => !a.startsWith('--') && (i === 0 || !['--style', '--assistant', '--module', '--dir'].includes(args[i - 1])))
if (id === undefined) {
  console.error('usage: node scripts/replay-prompts.mjs <prompt id> [--style declarative|imperative] [--assistant claude] [--module <id>] [--dir <folder>] [--keep] [--dry-run]')
  process.exit(2)
}

const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/views/common/i18n/en/prompts.json'), 'utf8'))
const item = catalog.items[id]
if (item === undefined) { console.error(`replay-prompts: there is no prompt "${id}" in the catalog`); process.exit(2) }

const style = option('style', 'declarative')
const assistant = option('assistant', 'claude')
const module = option('module', undefined)
const lines = item.lines ?? item[style]
if (lines === undefined) { console.error(`replay-prompts: prompt "${id}" has no "${style}" text`); process.exit(2) }
if (id === 'add-module' && module === undefined) { console.error('replay-prompts: add-module needs --module <id>, for instance --module validation'); process.exit(2) }

const fill = (text) => text.replaceAll('{{module}}', module ?? '').replaceAll('{{package}}', `@stone-js/${module ?? ''}`)
const STARTER = `basic-service-${style}`

/** The commands the text names between backticks, whole commands only (a flag or a word alone is not one). */
const named = lines.flatMap((l) => [...fill(l).matchAll(/`([^`]+)`/g)].map((m) => m[1])).filter((c) => /^(npm|npx) /.test(c))

/** A closed set: nothing else is ever run by this script, whatever a catalog says. */
const allowed = (c) =>
  /^npm create @stone-js(@latest)? [\w-]+ -- --starter [\w-]+ -y$/.test(c) ||
  /^npm install (-D )?@stone-js\/[\w-]+$/.test(c) ||
  c === 'npm test' ||
  /^npx stone mcp --init( --[\w-]+)?$/.test(c)

/**
 * What `stone mcp --init --<assistant>` must leave in the project, per assistant: its context file and its skills folder. A command
 * that exits 0 is not proof: before the flag existed, `stone mcp` ignored it, started the stdio server and exited 0 on a closed
 * stdin without installing anything. So a step can carry an `expect`, and the replay fails when the effect is absent.
 * (Paths are those of `stone-js-mcp-dev/src/assistants/targets.ts`.)
 */
const INSTALLED = {
  claude: { context: 'CLAUDE.md', skills: '.claude/skills' },
  cursor: { context: '.cursor/rules/stone-js.mdc', skills: '.cursor/skills' },
  codex: { context: 'AGENTS.md', skills: '.agents/skills' },
  copilot: { context: '.github/copilot-instructions.md', skills: '.github/skills' },
  gemini: { context: 'GEMINI.md', skills: '.gemini/skills' },
  antigravity: { context: 'AGENTS.md', skills: '.agents/skills' },
  agents: { context: 'AGENTS.md', skills: '.agents/skills' }
}
if (INSTALLED[assistant] === undefined) { console.error(`replay-prompts: unknown assistant "${assistant}", pick one of ${Object.keys(INSTALLED).join(', ')}`); process.exit(2) }
const installedBy = (cwd) => {
  const { context, skills } = INSTALLED[assistant]
  if (!fs.existsSync(path.join(cwd, context))) return `${context} was not written, so \`--init\` installed nothing for ${assistant}`
  const dir = path.join(cwd, skills)
  const found = fs.existsSync(dir) && fs.readdirSync(dir).some((d) => fs.existsSync(path.join(dir, d, 'SKILL.md')))
  return found ? undefined : `${skills}/<skill>/SKILL.md was not written, so \`--init\` installed no skills for ${assistant}`
}

const steps = []
const startsFrom = named.find((c) => c.startsWith('npm create '))
if (startsFrom === undefined) steps.push({ cmd: `npm create @stone-js@latest my-app -- --starter ${STARTER} -y`, cwd: '.', why: 'the existing project the prompt works in' })
for (const cmd of named) {
  if (cmd.startsWith('npm create ')) steps.push({ cmd, cwd: '.', why: 'named by the prompt' })
  else if (cmd.startsWith('npx stone mcp --init')) steps.push({ cmd: `${cmd} --${assistant}`, cwd: 'my-app', why: `named by the prompt, with the flag of the assistant (${assistant}); must leave its context file and skills`, expect: installedBy })
  else steps.push({ cmd, cwd: 'my-app', why: 'named by the prompt' })
}
// the commands an assistant is told to run by prose instead of between backticks
if (id === 'add-module') steps.push({ cmd: `npm install -D @stone-js/${module}`, cwd: 'my-app', why: 'the page says how to install the package' })
if (!steps.some((s) => s.cmd === 'npm test')) steps.push({ cmd: 'npm test', cwd: 'my-app', why: 'every prompt ends by verifying with the tests' })
// run npm test last, once everything the prompt installs is in place
steps.sort((a, b) => Number(a.cmd === 'npm test') - Number(b.cmd === 'npm test'))

for (const s of steps) if (!allowed(s.cmd)) { console.error(`replay-prompts: refusing to run "${s.cmd}", it is outside the closed set of commands`); process.exit(2) }

console.log(`replay of "${id}" (${item.lines === undefined ? style : 'one text'}), ${steps.length} step(s)`)
for (const [i, s] of steps.entries()) console.log(`  ${i + 1}. ${s.cmd}   [${s.cwd}] ${s.why}`)
if (flag('dry-run')) process.exit(0)

const dir = option('dir', undefined) ?? fs.mkdtempSync(path.join(os.tmpdir(), 'stone-prompt-replay-'))
fs.mkdirSync(dir, { recursive: true })
if (fs.readdirSync(dir).length > 0) { console.error(`replay-prompts: ${dir} is not empty`); process.exit(2) }
console.log(`in ${dir}\n`)

const env = { ...process.env, CI: '1', npm_config_audit: 'false', npm_config_fund: 'false', npm_config_update_notifier: 'false' }
const results = []
for (const s of steps) {
  const cwd = path.join(dir, s.cwd)
  const [bin, ...rest] = s.cmd.split(' ')
  const started = Date.now()
  const r = spawnSync(bin, rest, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  const seconds = Math.round((Date.now() - started) / 1000)
  const log = path.join(dir, `step-${results.length + 1}.log`)
  fs.writeFileSync(log, `$ ${s.cmd}\n${r.stdout ?? ''}\n${r.stderr ?? ''}\nexit ${r.status}\n`)
  const missing = r.status === 0 && s.expect !== undefined ? s.expect(cwd) : undefined
  const status = missing === undefined ? (r.status ?? 1) : 1
  results.push({ ...s, status, seconds, log })
  console.log(`${status === 0 ? 'PASS' : 'FAIL'}  ${s.cmd}  (exit ${r.status}, ${seconds}s, ${log})`)
  if (status !== 0) {
    if (missing !== undefined) console.log(`\nthe command exited 0 but ${missing}\n`)
    else console.log(`\n${`${r.stdout ?? ''}\n${r.stderr ?? ''}`.trim().split('\n').slice(-12).join('\n')}\n`)
    break
  }
}

const core = path.join(dir, 'my-app/node_modules/@stone-js/core/package.json')
if (fs.existsSync(core)) console.log(`\nresolved @stone-js/core ${JSON.parse(fs.readFileSync(core, 'utf8')).version}`)
const ok = results.length === steps.length && results.every((r) => r.status === 0)
console.log(ok ? `\nreplay ok: "${id}" works from the registry today.` : `\nreplay FAILED: "${id}" does not work from the registry today. Keep its \`since\` on a later release.`)
if (!flag('keep') && ok) {
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }) } catch { console.log(`could not remove ${dir}, remove it by hand`) }
} else console.log(`kept ${dir}`)
process.exit(ok ? 0 : 1)
