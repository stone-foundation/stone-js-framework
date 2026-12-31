# Stone.js · MCP dev server

[![npm license](https://img.shields.io/npm/l/@stone-js/mcp-dev)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/mcp-dev)](https://www.npmjs.com/package/@stone-js/mcp-dev)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/mcp-dev)](https://www.npmjs.com/package/@stone-js/mcp-dev)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

> Serve Stone.js's knowledge to your coding agent. One command — `stone mcp` — starts an MCP server exposing the framework's concepts, modules and best-practices (plus your own tools), so the LLM masters the context while you master the domain.

Part of **[Stone.js](https://stonejs.dev)**, the reference implementation of the
[Continuum Architecture](https://evens-stone.github.io/continuum-manifesto/manifesto): write your
domain once, and the context (runtime, protocol, caller) applies to it at run time.

## Install

```bash
npm i -D @stone-js/mcp-dev
```

## Usage

Installing it is the setup. This is dev tooling: the CLI auto-discovers the plugin from your
devDependencies, which registers `stone mcp` — there is **nothing to declare in `app/`**, no decorator
and no blueprint, because a development tool has no business in an application's module graph.

Configure it, if you want to, in the file that already configures your build:

```js
// stone.config.mjs
import { defineBuilderConfig } from '@stone-js/cli'

export default defineBuilderConfig({
  mcpDev: {
    name: 'my-app',              // the server name your agent sees
    tools: [myOwnTool],          // your own tools, defined outside app/
    publishContext: true         // default outside production
  }
})
```

### Register it for your agent

One command writes `.mcp.json` for you (create or merge, never clobbering your own config):

```bash
npx stone mcp --init
```

That is the whole setup: **you never start the server yourself.** It speaks MCP over **stdio**, so the
transport is the child process's own standard input and output. Your agent reads `.mcp.json`, spawns
its own `stone mcp` process and performs the handshake; a server you launch in a terminal has no
channel to your agent and would simply sit there. Restart your agent session after the first
`--init` so it picks the entry up.

The command hands the [MCP SDK](https://github.com/modelcontextprotocol) the built-in
framework-knowledge tools and lets the SDK own the protocol and run the handlers: these are dev and
knowledge helpers, not your domain, so they do not need to traverse the kernel. Every tool call is
logged to **stderr** (stdout is reserved for the JSON-RPC protocol), so running `npx stone mcp` in a
terminal lets you read those logs live. Useful for debugging, never required.

> `npx` is used because `@stone-js/cli` is a dev dependency of your project: the bare `stone` command
> only resolves if you also installed it globally (`npm i -g @stone-js/cli`). Inside a package script
> the prefix is unnecessary.

Or add the entry yourself (Claude Code, Cursor, Claude Desktop, …):

```jsonc
{ "mcpServers": {
  "stone": { "command": "npx", "args": ["stone", "mcp"] }
} }
```

`.mcp.json` can be committed or `.gitignore`d per developer.

### Install for your assistant in one command

Name your assistant and one command sets up everything it needs, inside your project:

```bash
npx stone mcp --init --claude
```

> Needs a version of `@stone-js/mcp-dev` newer than 0.8.20. On 0.8.20, `--init` only writes `.mcp.json`.

For each assistant it does three things:

1. **Registers the server** in the assistant's own project config (a merge: your other servers, your
   formatting and your line endings are kept).
2. **Copies the Stone.js skills** from this package into the assistant's skills folder. The skills are
   discovered when you run the command, so a skill added in a later version is installed too.
3. **Writes a context file**, in the file the assistant reads at the start of a session (`CLAUDE.md`,
   `AGENTS.md`, ...), with what the assistant needs to work on *this* project: the app, its `@stone-js/*`
   modules and adapters, the scripts and `stone test`, where the skills are and when to open each one,
   the tools of this MCP server, and a Pitfalls list (see below). It is built from your
   `package.json`, your `tsconfig.json` and the framework's own knowledge base, with no network.

| Flag | MCP server entry | Skills | Context file |
|---|---|---|---|
| `--claude` | `.mcp.json` | `.claude/skills/` | `CLAUDE.md` |
| `--cursor` | `.cursor/mcp.json` | `.cursor/skills/` | `.cursor/rules/stone-js.mdc` (always applied) |
| `--codex` | `.codex/config.toml` | `.agents/skills/` | `AGENTS.md` |
| `--copilot` | `.mcp.json` | `.github/skills/` | `.github/copilot-instructions.md` |
| `--gemini` | `.gemini/settings.json` | `.gemini/skills/` | `GEMINI.md` |
| `--antigravity` | `.agents/mcp_config.json` | `.agents/skills/` | `AGENTS.md` |
| `--agents` | `.mcp.json` | `.agents/skills/` | `AGENTS.md` |
| `--all` | every row above | | |

Flags combine (`--claude --cursor`), and a file two assistants share is written once.
`--agents` is the neutral choice: [`AGENTS.md`](https://agents.md) and `.agents/skills/` are read by
several assistants, which makes it the way to cover one that has no flag of its own. Windsurf has
no flag yet, because its project-level MCP file could not be confirmed from its documentation. Its
documentation does say it reads `AGENTS.md` and `.agents/skills/`, so `--agents` covers the context
file and the skills, and you register the server in Windsurf's own settings.

Each path in the table is the one the assistant's own documentation gives:
[Claude Code](https://code.claude.com/docs/en/skills) (also [memory](https://code.claude.com/docs/en/memory)
and [MCP](https://code.claude.com/docs/en/mcp)), [Cursor](https://cursor.com/docs/rules)
(also [skills](https://cursor.com/docs/skills) and [MCP](https://cursor.com/docs/mcp)),
[Codex](https://developers.openai.com/codex/skills) (also [AGENTS.md](https://developers.openai.com/codex/guides/agents-md)
and [MCP](https://developers.openai.com/codex/mcp)), GitHub Copilot in VS Code
([instructions](https://code.visualstudio.com/docs/copilot/customization/custom-instructions),
[skills](https://code.visualstudio.com/docs/copilot/customization/agent-skills) and
[MCP](https://code.visualstudio.com/docs/agents/reference/mcp-configuration)),
[Gemini CLI](https://geminicli.com/docs/cli/gemini-md/) and
[Antigravity CLI](https://antigravity.google/docs/mcp?tab=cli), the successor Google announced for it.
Those pages move: if one of them disagrees with the table, the page is right, and an issue is welcome.

A few things to know about what the assistants do with the files:

- **Claude Code** asks you to approve a project-scoped server from `.mcp.json` the first time.
- **Codex** reads `.codex/config.toml` only for a project you have marked as trusted. To register the
  server for yourself instead, run `codex mcp add stone -- npx stone mcp`.
- **Restart your assistant session** after the first install so it picks the files up.
- **Run the command again after you upgrade** `@stone-js/mcp-dev`: it refreshes the skills and the
  managed block of the context file.

#### What it will and will not touch

- **Only files inside your project.** A path that leaves it, including through a symlink, is
  refused. Nothing is ever deleted that you wrote.
- **The context file is yours.** The command owns one block between
  `<!-- stone-js:begin (managed by stone mcp --init, version X) -->` and `<!-- stone-js:end -->`.
  Text above and below it is never touched. A file that has no block gets one appended after a blank
  line, a missing file is created with only the block, and your line endings (LF or CRLF) are kept.
  If the markers are damaged (a begin with no end, two begins, an end first) the command refuses and
  asks you to fix them instead of guessing.
- **Skills carry a stamp.** Each installed skill folder holds a `.stone-js-install.json` with the
  package version and a hash of every file it copied. A folder with the stamp is updated; a file you
  edited inside it is kept and reported. A folder **without** our stamp (a skill with the same name that
  you wrote, or copied by hand) is skipped with a message: add `--force` to take it over, which replaces
  only the files this package ships.
- **Running it twice changes nothing.** The second run is byte-identical and says `unchanged`.
- **It decides everything before it writes anything.** If any target is refused (a damaged marker, a
  `.mcp.json` that is not valid JSON, a path outside the project), nothing is written and the exit code
  is not 0.
- **`--dry-run`** prints what would be created, updated, skipped or refused, and writes nothing.

```text
$ npx stone mcp --init --claude
mcp: installing for claude
  created      .mcp.json
  created      CLAUDE.md
  created      .claude/skills/stone-js
  created      .claude/skills/stone-js-adapters
  created      .claude/skills/stone-js-routing
mcp: 5 created
mcp: restart your assistant session so it picks the new files up
```

`--init` with no assistant flag is unchanged: it only writes `.mcp.json`. `--dry-run` and `--force` need
an assistant, and a flag with no `--init` is an error rather than something silently ignored.

### Framework-knowledge tools

| Tool | What it returns |
|---|---|
| `stone_search` | Search the knowledge base (concepts, modules, pitfalls, best-practices, gaps). |
| `stone_concept` | Explain a core concept by id (omit id to list them all). |
| `stone_modules` | The ecosystem modules and what each does. |
| `stone_best_practices` | The pitfalls (what a model gets wrong with Stone.js, each as never X, always Y, why, and the files that prove it), as entries and as text, then the framework conventions. |
| `stone_gaps` | What the framework does not (yet) provide, and what to reach for. |
| `stone_brief` | The full agent brief (`llms-full.txt`). |

### Pitfalls: never X, always Y

A model that has not seen Stone.js writes the API it expects, not the one that exists. The mistakes that
follow are specific and repeatable: `event.get('body')` taken for the request body, a route declared on
the application class (it answers 404), a service injected by type (it fails at its first use), a test
run with bare `vitest`. They are written once, in `src/pitfalls.ts`, at most fifteen entries, the
likeliest first:

```ts
{ id, never, always, why, evidence }
```

`never` and `always` are one line each, and `evidence` names the source or the test that proves the rule.
Three readers draw on that one list, so they cannot drift apart: the **Pitfalls** section of the context
file `stone mcp --init` writes (inside the managed block, never outside it), the `stone_best_practices`
tool, and the Pitfalls section of `stone_brief`. The `stone-js` skill points to it and does not repeat it.

The list is tested like the code it describes. Every `evidence` path must exist, so a rule cannot outlive
the file that proves it, and each rule that a running application can show is run on one, on the real
kernel, router and container. An entry added without a proof, or with a dash in it, fails the suite.

### App-introspection tools

These read *your* app's resolved configuration (read-only, secrets redacted), so the agent
understands the app you are building, not just the framework:

| Tool | What it returns |
|---|---|
| `stone_app` | App name, `env` (the `stone.env` the app resolved), `nodeEnv` (the `NODE_ENV` it booted with, from the snapshot), active platform, and counts of routes (not route groups), commands, providers and adapters. |
| `stone_routes` | Every route as the router answers it: one entry per method and path, with its full path (router prefix and controller path applied), name, `Class@action` handler, middleware and route options. A controller's actions are listed as routes, not as a tree to walk. |
| `stone_commands` | The CLI commands (name, alias, args, description). |
| `stone_adapters` | Registered adapters (platform, alias, default/current) and the active platform. |
| `stone_providers` | The service providers. |
| `stone_kernel` | The kernel pipeline: event handler, middleware, error handlers. |
| `stone_key_routes` | Key-routing definitions (event-bus / realtime): key to handler. |
| `stone_config` | A resolved `stone.*` config value by dotted key (secrets redacted); omit the key to list them. |
| `stone_describes` | Which application the answers above describe, how the server knows, which answers do not depend on the platform, which do, and anything the snapshot had to cut. |

#### Which application, exactly

`stone mcp` is a console command, so a blueprint it resolves itself is the one a **console** boot
produces: its adapters, its response type and every platform-conditional contribution belong to a
different application than the one you run under `stone dev`.

The build arranges all of it — nothing is declared in your application:

```bash
npm i -D @stone-js/mcp-dev
```

That is the whole setup, and there is deliberately nothing to add to `app/`. Introspection is a
development concern, so this package is **dev tooling only**: it ships a CLI plugin, the CLI
auto-discovers first-party plugins from your direct dependencies, and the plugin both registers the
`stone mcp` command and — on a development build (`dev`, `serve`, `preview`) — injects a hook that
writes your running app's resolved configuration to `.stone/app-context.json`.

Your application never imports this module, never declares it, and a production build carries none of
it. There is no decorator and no blueprint to activate: a development tool has no business in an
application's module graph, where it would make a production build depend on a package the app does
not need.

Run `stone dev` once and the agent sees the real thing: the platform you actually run, your adapters,
your resolved config. Until then the MCP server answers from its own boot and says so through
`stone_describes`, which separates what a console boot gets right from what it cannot know:
`stone_routes`, `stone_providers` and `stone_key_routes` read the same whatever the platform, while
`stone_app`, `stone_commands`, `stone_adapters`, `stone_kernel` and `stone_config` describe a console
application and each carries the reason.

The tools read the snapshot on every call, so an agent session that started before your first
`stone dev` (or that outlives a restart of it) sees the new snapshot without restarting `stone mcp`.

`stone_app` reports two environments, and they can differ. `env` is `stone.env`, the value your
application resolved. `nodeEnv` is the `NODE_ENV` the process had when it wrote the snapshot. Until
the CLI sets `stone.env` itself under `stone dev`, an app that does not set it resolves the framework
default, `production`, whatever `NODE_ENV` says; reading both is how you notice.

The snapshot is bounded, and what it cuts is reported, never silent. A very deep or very large
value, a circular reference, or a long string is replaced by a marker (`[truncated: ...]`,
`[circular: <path>]`), each cut is recorded under `truncated` in the snapshot, and
`stone_describes` lists the first ones. Route definitions are flattened before the cap applies, so a
controller's routes are never what gets cut.

Configure it in `stone.config.mjs` under `mcpDev` (server name, instructions, your own tools).
Opt out of publishing with `mcpDev: { publishContext: false }`: nothing is generated at all,
rather than code that ships and decides not to run.

The hook is joined to every entry the build generates, and the one a browser loads is among them. None
of this package reaches a page: `@stone-js/mcp-dev` is on the default list of
`stone.builder.browser.excludedModules`, so the import is removed from the browser build, and the
package has a `browser` export condition that resolves to a stand-in for the one function the hook
calls, with no Node code in it, for a bundler that keeps the import anyway.

A file rather than a dev endpoint, deliberately: the Blueprint is assembled once before the first
event and then read, so publishing it at boot *is* the value, not a snapshot of something moving. It
also needs no port to discover, adds no route to your application, and works for a CLI or an edge
context that has no HTTP surface at all.

Publishing is on outside production and off in it, since nothing there reads it. Override either way
with `mcpDev: { publishContext: true | false }`.

### Your own tools

Add project-specific tools in `stone.config.mjs` (they run in-process, so they receive their arguments
directly). Declare `inputSchema` for any tool that reads its arguments: a tool that publishes no schema
is advertised as taking none, and the agent's client drops what it would have sent. It is either a Zod
shape or a plain JSON Schema object, which needs no schema library:

```js
// stone.config.mjs
import { defineBuilderConfig } from '@stone-js/cli'

export default defineBuilderConfig({
  mcpDev: {
    name: 'my-app-dev',
    tools: [
      {
        name: 'db_schema',
        description: 'Return the schema of one table',
        inputSchema: {
          type: 'object',
          properties: { table: { type: 'string', description: 'The table name' } },
          required: ['table']
        },
        handler: ({ table }) => readSchema(table)
      }
    ],
    report: { token: process.env.GITHUB_TOKEN, repo: 'my-org/my-app' } // enables the GitHub report tools
  }
})
```

A tool whose `inputSchema` is neither a Zod shape nor a readable JSON Schema makes `stone mcp` fail at
startup with an error that names the tool, instead of starting a server that cannot announce it.

The knowledge base and `llms.txt` helpers are also exported directly (`stoneMcpTools`,
`searchKnowledge`, `generateLlmsTxt`, `generateLlmsFullTxt`) if you want to serve them elsewhere.

## Check the application: `stone check`

> New after 0.8.20: it is not in the published version yet.

`stone check` validates the application's Blueprint and its project, and tells you, or your coding
assistant, exactly what is wrong and what to do about it. It starts nothing: the application is
assembled the way `stone dev` assembles it, and the adapter that would listen is replaced by one that
does nothing, so no port is bound and no event is read, whatever adapters the application has (and
even when it has none).

```bash
npx stone check            # for a person
npx stone check --json     # for a program: one JSON document on stdout, nothing else
npx stone check --strict   # warnings fail the check too
```

```
error  STONE_CHECK_NO_ADAPTER
  The application registers no adapter, so nothing can start it: an adapter is what turns a platform's events into Stone.js events.
  where: stone.adapters
  fix:   Add the adapter of the platform you run on, for example `@NodeHttp()` from `@stone-js/node-http-adapter` on the application class (or `nodeHttpAdapterBlueprint` with `define*`).
  docs:  /docs/foundations/adapters
```

Every finding has the same six fields: a stable `code` (`STONE_CHECK_...`, safe to match on), a
`severity` (`error`, `warning` or `info`), a `message`, a `fix` (one sentence naming the exact thing to
add or change), a `docs` path on the documentation site, and `where` (a blueprint key, a file, a
package or a route).

**Exit code.** `0` when the application passes, `1` when it has an error (or a warning, under
`--strict`), `2` when the check could not run, for example because the build failed. With `--json` the
document says why, in `error`.

**JSON.** `--json` prints one document on stdout and nothing else: what the build and the application
print while it runs goes to stderr. Its shape is `check.schema.json`, shipped with the package and
exported as `@stone-js/mcp-dev/check.schema.json`; `schemaVersion` is `1`, and a field is only ever
added within a version.

| Code | Severity | What it finds |
| --- | --- | --- |
| `STONE_CHECK_NO_ADAPTER` | error | The application registers no adapter. |
| `STONE_CHECK_NO_DEFAULT_ADAPTER` | error | Several adapters are registered and none is the default. |
| `STONE_CHECK_NO_EVENT_HANDLER` | error | No main event handler is declared. |
| `STONE_CHECK_DUPLICATE_ROUTE` | error | Two routes share a method, a path, a domain and a protocol. |
| `STONE_CHECK_ROUTE_WITHOUT_HANDLER` | error | A route declares neither an action nor a `redirect`. |
| `STONE_CHECK_ROUTE_WITHOUT_PATH` | error | A route or a group has no `path`: the router drops it, and what is inside it, without an error. |
| `STONE_CHECK_LEGACY_DECORATORS` | error | A transformer emitted legacy decorators, which the framework refuses. |
| `STONE_CHECK_BOOT_FAILED` | error | The application could not be assembled for another reason. |
| `STONE_CHECK_TSCONFIG_DECORATORS` | error | Decorators are used and `tsconfig.json` does not set `experimentalDecorators: true` (it is for the type checker only). |
| `STONE_CHECK_TEST_RUNNER_DECORATORS` | error | The `test` script runs Vitest directly on decorated code, so it emits legacy decorators. |
| `STONE_CHECK_UNKNOWN_KEY` | warning | A `stone.*` key is one slip away from a real one (`stone.kernal`). |
| `STONE_CHECK_ROUTE_OPTION_TYPO` | warning | A route option nothing reads is one slip away from one that something does (`validate` for `validation`). |
| `STONE_CHECK_MODULE_NOT_ACTIVATED` | warning | A `@stone-js/*` module is in `package.json` and the application never turns it on. |
| `STONE_CHECK_REFLECT_METADATA` | warning | `reflect-metadata` is installed or imported, and Stone.js never reads it. |
| `STONE_CHECK_NO_TEST_SCRIPT` | warning | `package.json` has no `test` script. |
| `STONE_CHECK_INCOMPLETE` | info | The application could not be assembled, so the checks that need the whole blueprint were skipped. |

The rules only speak when they are sure. A key the framework has never heard of is usually yours, so a
setting is called a typo only when it is one or two letters away from a known one; a `tsconfig.json`
that extends a base from a package is not guessed at; a decorator in a comment is not a decorator.

**For your assistant.** The MCP server (`stone mcp`) offers the same checker as the tool `stone_check`. It
answers from the configuration the running application published, so run `stone dev` once; without it,
it says to run `stone check --json`. Tell the assistant to run `stone check --json` after every change
and to read `findings[].fix`.

**In CI.** `npx stone check --strict` fails the build on any finding above `info`.

## Agent Skills

The package ships [Agent Skills](https://agentskills.io) (`stone-js`, `stone-js-routing`,
`stone-js-adapters`) under [`skills/`](./skills): portable `SKILL.md` folders that teach a
skills-compatible agent the framework's conventions on demand. They complement the MCP tools (the
tools introspect the app; the skills say how to build it).

Let the command put them where your assistant reads them (see
[Install for your assistant in one command](#install-for-your-assistant-in-one-command)):

```bash
npx stone mcp --init --claude
```

That needs a version newer than 0.8.20. By hand, copy the folders you want into your assistant's
skills directory, for example `cp -R node_modules/@stone-js/mcp-dev/skills/stone-js* .claude/skills/`.

## Documentation

Full documentation: **[stonejs.dev/docs/extensions/mcp](https://stonejs.dev/docs/extensions/mcp)**.

## License

[MIT](https://opensource.org/licenses/MIT) © Evens Pierre ("Mr. Stone") and the Stone.js contributors.
