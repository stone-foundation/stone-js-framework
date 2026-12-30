# Stone.js Agent Skills

These are [Agent Skills](https://agentskills.io) for building Stone.js apps: portable folders, each
with a `SKILL.md` (name, description, instructions), that a skills-compatible agent (Claude Code,
Cursor, Copilot, Gemini CLI, OpenCode, Goose, …) loads on demand via progressive disclosure. They
are the framework's conventions, packaged so the agent applies them without you re-explaining them.

They pair with the `stone mcp` server: the skills tell the agent *how* to build with Stone.js, and
the `stone_*` MCP tools let it introspect *this* app (routes, commands, adapters, config) in real
time.

## Skills

Start with `stone-js`: it holds the model every other skill builds on, and an index of the others.

### The core

| Skill | Use it when |
|---|---|
| `stone-js` | Writing, structuring, or reviewing any Stone.js app: the model, the rules, the event accessors, decorator semantics. |
| `stone-js-routing` | Adding or changing routes, controllers, pages, route names, groups, or key routing. |
| `stone-js-handlers-and-events` | Writing handlers, services, middleware, hooks or providers, or following one event through the kernel. |
| `stone-js-config` | Reading or writing configuration, activating a module, or when a setting has no effect. |
| `stone-js-validation-and-errors` | Validating input, writing error handlers, or choosing the status and body of a failure. |
| `stone-js-auth` | Requiring a login or a scope, or letting a caller touch only their own records. |

### Spec-driven development

The spec says what correct means; the agent derives the schema, the tests and the code from it, and a
reviewer judges the result against it. The three skills are one loop: write, implement, verify.

| Skill | Use it when |
|---|---|
| `stone-js-spec-writing` | A feature is described in words, or a spec or its acceptance criteria must be written, reviewed or tightened. |
| `stone-js-spec-driven` | Implementing a feature from a spec in `specs/`: the schema, acceptance tests first, the code, then the gates. |
| `stone-js-review` | Reviewing or approving a change written against a spec, or any generated change whose green tests are not trusted. |

### Build, run and test

| Skill | Use it when |
|---|---|
| `stone-js-testing` | Writing or fixing a test, or when a test throws a decorator error. |
| `stone-js-build-and-cli` | A build or a bundle fails, configuring the builder, or checking a deployment. |
| `stone-js-common-errors` | An error message or a silent misbehaviour needs a quick diagnosis. |
| `stone-js-adapters` | Choosing where the app runs or adding a deploy target. |
| `stone-js-faas` | Running on a function platform such as AWS Lambda. |

### Frontend and modules

| Skill | Use it when |
|---|---|
| `stone-js-react` | Building pages with React, server rendering, or a single-page app. |
| `stone-js-mobile` | Building a mobile application. |
| `stone-js-i18n` | Translating an application. |
| `stone-js-modules` | Using an optional module (cache, queue, mail, realtime and the like). |

## Install

Skills are read from your agent's skills directory. Copy (or symlink) the ones you want:

```bash
# Claude Code (project scope)
mkdir -p .claude/skills
cp -R node_modules/@stone-js/mcp-dev/skills/stone-js* .claude/skills/
```

Other agents use their own directory (`.cursor/skills`, `.github/skills`, …); see your agent's
docs. Each skill is a self-contained folder, so copying the folder is all that is needed.
