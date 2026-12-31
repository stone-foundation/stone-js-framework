# Stone.js Agent Skills

These are [Agent Skills](https://agentskills.io) for building Stone.js apps: portable folders, each
with a `SKILL.md` (name, description, instructions), that a skills-compatible agent (Claude Code,
Cursor, Copilot, Gemini CLI, OpenCode, Goose, …) loads on demand via progressive disclosure. They
are the framework's conventions, packaged so the agent applies them without you re-explaining them.

They pair with the `stone mcp` server: the skills tell the agent *how* to build with Stone.js, and
the `stone_*` MCP tools let it introspect *this* app (routes, commands, adapters, config) in real
time.

## Skills

| Skill | Use it when |
|---|---|
| `stone-js` | Writing, structuring, or reviewing any Stone.js app (the core model + conventions). |
| `stone-js-routing` | Adding or changing routes, controllers, or HTTP endpoints. |
| `stone-js-adapters` | Choosing where the app runs or adding a deploy target. |

## Install

Let `stone mcp --init` do it. Name your assistant and the skills are copied into its skills folder,
next to the MCP server entry and a context file that says when to open each skill:

```bash
npx stone mcp --init --claude   # .claude/skills/ and CLAUDE.md
npx stone mcp --init --cursor   # .cursor/skills/ and .cursor/rules/stone-js.mdc
npx stone mcp --init --agents   # .agents/skills/ and AGENTS.md
```

`--codex`, `--copilot`, `--gemini`, `--antigravity` and `--all` are there too: the
[package README](../README.md#install-for-your-assistant-in-one-command) lists the folder each one
uses and what the command will and will not touch. The command needs a version newer than 0.8.20.

By hand, each skill is a self-contained folder, so copying the folder is all that is needed:

```bash
mkdir -p .claude/skills
cp -R node_modules/@stone-js/mcp-dev/skills/stone-js* .claude/skills/
```
