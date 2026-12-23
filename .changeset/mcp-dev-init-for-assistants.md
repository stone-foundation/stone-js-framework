---
"@stone-js/mcp-dev": patch
---

feat(mcp-dev): `stone mcp --init` installs the skills, the context file and the MCP entry for the assistant you name

`stone mcp --init` only wrote `.mcp.json`. The skills the package ships had to be copied by hand, and nothing told the assistant which modules, scripts and rules apply to the project.

Name an assistant and one command does all three, inside the project: `--claude`, `--cursor`, `--codex`, `--copilot`, `--gemini`, `--antigravity`, `--agents` (the neutral `AGENTS.md` and `.agents/skills/` convention), or `--all`. Each puts the server entry in that assistant's project config (merged, never replacing your own servers), copies the skills into its skills folder, and writes a context file (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.github/copilot-instructions.md`, `.cursor/rules/stone-js.mdc`). The context file lists your modules, adapters and scripts, the tools of this server, where the skills are and the rules that prevent the known traps. It is built from your `package.json`, your `tsconfig.json` and the framework's knowledge base, with no network. The paths follow each assistant's own documentation; Windsurf has no flag because its project-level MCP file could not be confirmed (`--agents` covers its context file and skills).

- Your own text stays yours: the command owns one block between `stone-js:begin` and `stone-js:end` markers, keeps what is above and below it, appends the block to an existing file that has none, and refuses a file whose markers are damaged. LF and CRLF files keep their line endings.
- Installed skills carry a stamp with the package version. A stamped skill is updated (a file you edited is kept), a folder without the stamp is skipped unless you pass `--force`, and nothing you wrote is deleted. Skills are discovered when the command runs, `references/` folders included.
- Nothing is written outside the project, including through a symlink. The command decides everything before it writes: if any target is refused, nothing is written and the exit code is not 0.
- Running it again changes nothing and says `unchanged`. `--dry-run` prints what it would do and writes nothing.
- `stone mcp --init` with no assistant flag is unchanged. A word where a flag belongs (`--init claude`), an unknown option, or `--dry-run`, `--force` or an assistant flag without `--init` is now an error that names the options that exist.
