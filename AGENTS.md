# AGENTS.md

The instructions for any coding agent working in this repository, and a map for any human. It is the
single source of truth: `CLAUDE.md` imports it and everything else points here. Humans start with
[`CONTRIBUTING.md`](./CONTRIBUTING.md). Tooling is explained in [`MONOREPO.md`](./MONOREPO.md) and what counts
as public API in [`STABILITY.md`](./STABILITY.md); neither is repeated here.

## What Stone.js is

Stone.js is the reference implementation of the Continuum Architecture (the manifesto is linked from
[`README.md`](./README.md)). An application is not an object but an act:
`Application = Domain × Context → Resolution`. You write the domain once; Stone.js is the context that
applies to it at run time, so one framework serves backend and frontend, cloud-native from the start
(build once, deploy anywhere: Node, serverless, browser, CLI, edge). It serves JavaScript and TypeScript
applications alike. Every package is published under `@stone-js/*`, all from this one repository.

| Dimension | Incarnation | Role |
|---|---|---|
| **Setup** | Blueprint (`@stone-js/config` and the BlueprintBuilder of the core) | One configuration manifest, built once before any event, by decorator introspection or by imperative meta-modules |
| **Integration** | Adapters, one package per platform | Capture raw causes, normalise them into intentions (`IncomingEvent`), turn responses back into native effects |
| **Initialization** | Kernel (`@stone-js/core`) | Applies the container (an ephemeral execution context per event) and the domain to the intention; middleware, hooks, error handlers |
| **Functional** | Your code | Handlers and services, no imposed structure |

## Principles that do not bend

- **Platform-agnostic core.** No HTTP, CLI or browser vocabulary in `@stone-js/core`. A leak is a bug to fix.
- **Micro-kernel.** The core depends only on `pipeline`, `service-container` and `config`. Everything else plugs
  in through blueprints, providers and adapters, and the core never depends on what plugs into it.
- **Both paradigms at parity.** Declarative (decorators) and imperative (`define*` helpers that produce
  meta-modules `{ module, isClass?, isFactory? }`). Whatever one can express, the other can.
- **Decorators are TC39 2023-11**, read at run time through `Symbol.metadata`. Never `reflect-metadata`. An
  application's `tsconfig.json` sets `experimentalDecorators: true` for the type checker only: the published
  signatures are legacy-shaped on purpose (see `CONTRIBUTING.md`). Do not "fix" them.
- **Three forms everywhere**: class, factory, function. The function form never receives the container, and
  providers forbid the function form.
- **All configuration is dotted `stone.*` keys** on the Blueprint. The documented keys are public API.
- **ESM only** (`"type": "module"`, `"sideEffects": false`), strict TypeScript, lint with `ts-standard`.
- **Private or protected constructors plus `static create()`.**
- **Internal dependencies are `workspace:*`** (`workspace:^` for internal peer dependencies), never a fixed number.
- **Every bug fix gets a behavioural test**: real objects, never a mock of the thing the test is about.
- **`docs/` in a package is TypeDoc output**, removed by each build. Never keep durable content there.

## Repository map

One git repository, one pnpm workspace. Rows run from the primitives, through the kernel, out to the adapters,
the frontend layers and the modules that plug into it.

| Directory | Package or role |
|---|---|
| `stone-js-pipeline` | Primitive. `@stone-js/pipeline`: chain of responsibility, the middleware engine |
| `stone-js-service-container` | Primitive. `@stone-js/service-container`: dependency injection |
| `stone-js-config` | Primitive. `@stone-js/config`: the Blueprint store and zero-dependency helpers |
| `stone-js-core` | Kernel. `@stone-js/core`: the platform-agnostic micro-kernel (factory, kernel, hooks, errors) |
| `stone-js-http-core` | Cross-cutting. `@stone-js/http-core`: HTTP primitives, independent of the runtime |
| `stone-js-router` | Cross-cutting. `@stone-js/router`: universal routing, Node and browser |
| `stone-js-env` | Cross-cutting. `@stone-js/env`: environment variables |
| `stone-js-filesystem` | Cross-cutting. `@stone-js/filesystem`: filesystem contract, uploaded files |
| `stone-js-browser-core` | Cross-cutting. `@stone-js/browser-core`: browser HTTP and event primitives |
| `stone-js-config-source` | Cross-cutting. `@stone-js/config-source`: env, file, HTTP and secret sources loaded into the Blueprint |
| `stone-js-telemetry` | Cross-cutting. `@stone-js/telemetry`: spans, counters and gauges |
| `stone-js-node-http-adapter` | Adapter. `@stone-js/node-http-adapter`: Node HTTP server |
| `stone-js-node-cli-adapter` | Adapter. `@stone-js/node-cli-adapter`: Node command line |
| `stone-js-node-ws-adapter` | Adapter. `@stone-js/node-ws-adapter`: Node WebSocket server |
| `stone-js-browser-adapter` | Adapter. `@stone-js/browser-adapter`: browser single-page applications |
| `stone-js-fetch-adapter` | Adapter. `@stone-js/fetch-adapter`: Web-standard Fetch runtimes |
| `stone-js-edge-adapter` | Adapter. `@stone-js/edge-adapter`: WinterCG and other edge runtimes |
| `stone-js-react-native-adapter` | Adapter. `@stone-js/react-native-adapter`: React Native deep links and navigation |
| `stone-js-aws-lambda-adapter` | Adapter. `@stone-js/aws-lambda-adapter`: generic AWS Lambda |
| `stone-js-aws-lambda-http-adapter` | Adapter. `@stone-js/aws-lambda-http-adapter`: AWS Lambda HTTP triggers |
| `stone-js-aws-apigw-ws-adapter` | Adapter. `@stone-js/aws-apigw-ws-adapter`: API Gateway WebSockets |
| `stone-js-gcp-cloud-functions-adapter` | Adapter. `@stone-js/gcp-cloud-functions-adapter`: generic Google Cloud Functions |
| `stone-js-gcp-cloud-functions-http-adapter` | Adapter. `@stone-js/gcp-cloud-functions-http-adapter`: Google Cloud Functions HTTP |
| `stone-js-azure-functions-adapter` | Adapter. `@stone-js/azure-functions-adapter`: generic Azure Functions |
| `stone-js-azure-functions-http-adapter` | Adapter. `@stone-js/azure-functions-http-adapter`: Azure Functions HTTP |
| `stone-js-alibaba-fc-adapter` | Adapter. `@stone-js/alibaba-fc-adapter`: generic Alibaba Cloud Function Compute |
| `stone-js-alibaba-fc-http-adapter` | Adapter. `@stone-js/alibaba-fc-http-adapter`: Alibaba Function Compute HTTP |
| `stone-js-tencent-scf-adapter` | Adapter. `@stone-js/tencent-scf-adapter`: generic Tencent Cloud SCF |
| `stone-js-tencent-scf-http-adapter` | Adapter. `@stone-js/tencent-scf-http-adapter`: Tencent SCF HTTP |
| `stone-js-use-view` | Frontend. `@stone-js/use-view`: the view-engine layer, agnostic of any view library and reusable by other ones |
| `stone-js-use-react-core` | Frontend. `@stone-js/use-react-core`: the platform-independent half of the React integration |
| `stone-js-use-react` | Frontend. `@stone-js/use-react`: React on the web (SSR, SSG, CSR) |
| `stone-js-use-react-native` | Frontend. `@stone-js/use-react-native`: React Native renderer |
| `stone-js-store` | Frontend. `@stone-js/store`: universal store with SSR hydration |
| `stone-js-i18n` | Module. `@stone-js/i18n`: internationalisation, per-event locale |
| `stone-js-validation` | Module. `@stone-js/validation`: input validation from Standard Schema libraries |
| `stone-js-auth` | Module. `@stone-js/auth`: stateless JWT and OAuth authentication |
| `stone-js-authz` | Module. `@stone-js/authz`: authorization, the same rules on server and client |
| `stone-js-resources` | Module. `@stone-js/resources`: shape what the domain returns |
| `stone-js-openapi` | Module. `@stone-js/openapi`: OpenAPI derived from schemas and routes |
| `stone-js-realtime` | Module. `@stone-js/realtime`: channels, presence and broadcast |
| `stone-js-event-bus` | Module. `@stone-js/event-bus`: emit events, route incoming bus messages |
| `stone-js-queue` | Module. `@stone-js/queue`: jobs with delay, retries and backoff |
| `stone-js-cache` | Module. `@stone-js/cache`: cache with stores, tags and remember |
| `stone-js-cloud-file` | Module. `@stone-js/cloud-file`: cloud storage drivers for the filesystem contract |
| `stone-js-rate-limit` | Module. `@stone-js/rate-limit`: throttle a subject with a driver you choose |
| `stone-js-notifications` | Module. `@stone-js/notifications`: notifications delivered out of band |
| `stone-js-mcp` | Module. `@stone-js/mcp`: your routes as tools an AI agent can call |
| `stone-js-mcp-dev` | Tooling. `@stone-js/mcp-dev`: `stone mcp`, framework knowledge served to a coding agent |
| `stone-js-testing` | Tooling. `@stone-js/testing`: boot a real app in memory and dispatch events |
| `stone-js-cli` | Tooling. `@stone-js/cli`: builds every project type (Rollup, Vite), codegen into `.stone/` |
| `stone-js` | Tooling. `@stone-js/create`: the scaffolder behind `npm create @stone-js` |
| `stone-js-starters` | Tooling. `@stone-js/starters`: the project templates copied into new applications |
| `stone-js-blog-starters` | Tooling. `@stone-js/blog-starters`: the opt-in templates of the blog recipes |
| `stone-js-website` | Private. `@stone-js/website`: stonejs.dev, a Stone.js SSG app that holds the docs and the blog (there is no separate docs project); its `ARCHITECTURE.md` is its contract |
| `stone-js-lab` | Private. `@stone-js/lab`: runnable applications (`apps/`) and the agent benchmark (`agent-bench/`) |
| `api` | The checked-in public API surface: one `.api.txt` per entry point, with a tier per name |
| `scripts` | Repository scripts (API report, audits, checks) and their tests |
| `.changeset` | Changesets configuration and the pending release notes |
| `.github` | CI workflows, issue and pull request templates, code owners, Dependabot |

## Commands

Run from the repository root, with the Node version pinned in .nvmrc (22.24.0, the floor of every package) and the
version of pnpm pinned by the packageManager field of the root package.json (run corepack enable once).

- `pnpm install`: install everything and link the internal packages.
- `pnpm run build:ci`: build the published packages, in dependency order. This is the CI build, what tests need and
  what the API report reads.
- `pnpm build`: build every package, the website, the lab and the starters included (it runs `pnpm -r`, not turbo).
  It rewrites the tracked file stone-js-website/app/version.ts: do not commit that change.
- `pnpm --filter @stone-js/<pkg>... build`: build one package and the packages it depends on.
- `pnpm --filter @stone-js/<pkg> test`, `pnpm --filter @stone-js/<pkg> test:cvg` (with coverage),
  `pnpm --filter @stone-js/<pkg> lint`, `pnpm --filter @stone-js/<pkg> lint:fix`. Lint checks src only, but lint:fix
  also rewrites the tests folder, so it can touch lines you did not write: read its diff, or fix src alone with
  `pnpm --filter @stone-js/<pkg> exec ts-standard --fix src`.
- `pnpm run lint:ci`, `pnpm run typecheck:ci`, `pnpm run test:ci`, `pnpm run test:lab`: the gates of CI, all packages.
- `pnpm run api:check`: the build matches the checked-in API surface. `pnpm run api:report` regenerates it (see the
  forbidden shortcuts below).
- `pnpm run check:dts`, `pnpm run check:exports`: published declarations and exports targets are sound.
- `pnpm run test:scripts`: the tests of the repository scripts. `pnpm run audit:ci`: security audit of every lockfile.
- `pnpm run smoke:ci`: build the lab applications and read back what they serve.
- `pnpm --filter @stone-js/website run check`, `pnpm --filter @stone-js/website run test`: website contract and samples.
- `pnpm run verify`: the local gate, most of the above in one command (see below).
- `pnpm changeset`: record a release note. `pnpm run check:agents`: these agent files follow their contract.

## How to verify

Read the output, not only the exit code. Build the dependencies before testing a package
(`pnpm --filter @stone-js/<pkg>... build`).

1. The package you touched: `pnpm --filter @stone-js/<pkg> test` and `pnpm --filter @stone-js/<pkg> lint`.
2. You touched an export, a decorator, a `define*` helper or a name cited by a README or the site:
   `pnpm run build:ci`, then `pnpm run api:check`.
3. You touched `scripts/`: `pnpm run test:scripts`. Website content: the two website commands above. An agent file
   (`AGENTS.md`, `CLAUDE.md`, anything under `.claude/`): `pnpm run check:agents`.
4. Before a pull request: `pnpm run verify`. It runs lint, build, typecheck, API check, tests with coverage,
   audit, declaration check, script tests and smoke. It does not run `check:exports`, `test:lab` or the website
   checks: CI does.

Phantom lint errors that a rebuild does not clear come from a stale `ts-standard` cache: run the command once
with `XDG_CACHE_HOME=$(mktemp -d)` in front of it.

## Skills and agents

Procedures are plain Markdown files in the .claude folder, so any agent can read them.

- `.claude/skills/contrib-fix-a-bug/SKILL.md`: a bug is reported or found; failing behavioural test first, then the fix.
- `.claude/skills/contrib-change-public-api/SKILL.md`: an export, decorator, `define*` helper or `stone.*` key is added, moved or removed.
- `.claude/skills/contrib-add-a-package/SKILL.md`: a new `@stone-js/*` package is created.
- `.claude/skills/contrib-write-a-changeset/SKILL.md`: a change is user-facing and needs its release note.
- `.claude/skills/contrib-open-a-pull-request/SKILL.md`: the branch, title, labels and description of a pull request.
- `.claude/skills/contrib-verify-before-done/SKILL.md`: before saying a task is finished; run the gates and report.
- `.claude/agents/reviewer.md`: an independent review of a diff; it is given the change, not the author's verdict.

## Rules that hold

A rule is held when CI or a script fails as soon as it is broken. The check is named.

- The pull request title is a Conventional Commit (commitlint in `pr-checks.yml`). A local `commit-msg` hook checks
  each commit message.
- The branch is named `<type>/<slug>` and the pull request has at least one label (`pr-checks.yml`).
- On a 0.x version every changeset declares `patch` only (`pr-checks.yml`, waivable by a maintainer label).
- Every published package is in the `fixed` group of `.changeset/config.json` (`pr-checks.yml`).
- Lint passes in every library package (`pnpm run lint:ci`); sources and tests typecheck (`pnpm run typecheck:ci`).
  The website, the lab and the starters are outside `lint:ci` and `test:ci`; they have their own checks below.
- Tests pass and coverage stays at or above the package's threshold, 90 % by default (`pnpm run test:ci`).
- The exported names and their tiers match `api/` (`pnpm run api:check`); declarations and `exports` targets are sound
  (`pnpm run check:dts`, `pnpm run check:exports`).
- Every `package.json` declares the Node floor that `.nvmrc` pins (`pnpm run test:scripts`).
- No advisory at moderate level or above in any lockfile (`pnpm run audit:ci`, in CI and in the pre-push hook).
- The lab applications pass their tests and their built output serves what it should (`pnpm run test:lab`, `pnpm run smoke:ci`).
- The website's code samples compile against the built packages, and its layers, copy and catalogs hold
  (`pnpm --filter @stone-js/website run check`).
- These agent files follow their contract (`pnpm run check:agents`).

## Rules that are conventions

Nothing fails when these are broken, so review is what holds them. Keep them anyway.

- The non-negotiable principles above: agnostic core, micro-kernel, parity, three forms, `stone.*` keys, TC39 decorators,
  private constructors, `workspace:*`, ESM only. Lint and the compiler catch some violations by accident, not by design.
- A bug fix comes with a behavioural regression test; a test asserts behaviour, not that a mock was called.
- A user-facing change carries a changeset. CI does not check that one exists; it only checks that on 0.x it is `patch`.
- A pull request carries exactly one `type:` label and one `area:` label, and closes its issue with `Closes #<number>`.
- Docs and README are updated when the public API changes. A breaking change waits for the next major (`STABILITY.md`).
- Everything written in the repository is English, public and free of private material: no email address, account
  name, token or local path. Say "JavaScript and TypeScript", never "TypeScript" alone; never compare Stone.js
  with another framework; no performance figures; no pre-release or experimental label on a published package
  (`STABILITY.md` says there is no experimental tier); no long dashes in new text.
- SonarCloud analyses every pull request from this repository and reports its quality gate. Whether that blocks a
  merge is a setting of the hosting service, not something a file here holds.
- One task, one branch, one `git worktree`; commit by named paths; the conventions of `CONTRIBUTING.md`.

## Forbidden shortcuts

- Never edit `api/*.txt` by hand. Regenerate it with `pnpm run api:report`, and only right after a fresh
  `pnpm run build:ci`: a report read from a stale build writes a false baseline and drops real names.
- Never edit generated output: `dist/`, `docs/`, `coverage/`, `.stone/`, lockfiles by hand, the `api/` reports.
- Never weaken a test, a threshold, a gate or an accepted-advisory list to get green. Fix the cause or say it is open.
- Never mock what the test is about. Never skip or delete a test to pass.
- Never push to `main`, force-push, rewrite published history, or bypass hooks (`--no-verify`).
- Never publish, tag or release (`npm publish`, `changeset publish`, version bumps). A maintainer does.
- Never dismiss, suppress or auto-close a security alert (Dependabot, code scanning, audit). Fix it or raise it.
- Never run `git reset --hard`, `git clean`, `git checkout -- .`, `git stash`, `git add -A` or `git add .`: they
  destroy or sweep in other people's work in a shared clone. Stage the paths you mean. (The pre-commit hook takes
  its own transient stash while it lints; that is normal.)
- Never print or commit credentials, and never copy a token, an account name or an address into a file.

## How to report

End every task with: the branch and the commits (`git log --oneline origin/main..HEAD`); what changed and why,
with the files; the commands you ran and their real results (counts, exit codes); what you did **not** run or
verify, said plainly; and the decisions a human should confirm, plus anything you found but did not fix (path and
line). Never claim a check you did not run.
