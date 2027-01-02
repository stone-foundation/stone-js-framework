# Contributing to Stone.js

Thanks for your interest in improving Stone.js! This is a **monorepo**: every `@stone-js/*` package lives here and is
released together. You can work by hand or with a coding agent; this page covers both. The tooling is explained in
[MONOREPO.md](./MONOREPO.md), the map of the repository and the rules agents follow are in [AGENTS.md](./AGENTS.md).

## Where to start

- **New here?** Pick a [`good first issue`](https://github.com/stone-foundation/stone-js-framework/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22): each one comes with context, file pointers, and acceptance criteria.
- **Wondering where the project is going?** See the [roadmap](./ROADMAP.md).
- **Questions?** Ask in [Discussions Q&A](https://github.com/stone-foundation/stone-js-framework/discussions) or on [Discord](https://discord.gg/3g93ppqMGH). **API ideas?** Open a thread in Ideas / RFC before writing code: it saves everyone time.
- **Building something with Stone.js?** Tell us in Show and tell; real-world feedback is the most valuable contribution you can make.

## Start in five minutes

You need [git](https://git-scm.com), **Node.js >= 22.24.0** (the floor of the whole framework, pinned in `.nvmrc`;
every package declares `engines.node >= 22.24.0`) and **corepack**, which ships with Node. Fork the repository on
GitHub, then:

```bash
git clone https://github.com/<your-account>/stone-js-framework.git
cd stone-js-framework
corepack enable       # once: gives you the pnpm version this repository pins
pnpm install          # installs everything and links the internal packages
pnpm run build:ci     # builds every published package, in dependency order
```

Corepack may say it is about to download pnpm the first time: let it. On a recent laptop the install takes under a
minute and the build one to three minutes. Then check that your setup works by testing and linting one package:

```bash
pnpm --filter @stone-js/router test
pnpm --filter @stone-js/router lint
```

A package's tests read the built output of the packages it depends on, so build once before the first test, and
again after pulling changes to another package (without it, most of a package's test files fail at import). To
rebuild one package and what it depends on: `pnpm --filter @stone-js/<pkg>... build`.

`pnpm build` builds everything, the website, the lab applications and the starters included. You rarely need it,
and it rewrites one tracked file of the website (`stone-js-website/app/version.ts`), which you should not commit.

## Two ways to work

### By hand

Follow [Your first change](#your-first-change) below. Nothing else is needed: the scripts in the root
`package.json` and the checks of CI are the whole toolbox, and [MONOREPO.md](./MONOREPO.md) explains each piece.

### With an agent

Any coding agent can work here. It needs to read one file:

- **`AGENTS.md`** at the root is the reference (principles, repository map, commands, which rules a check holds and
  which are conventions, what is forbidden). Many coding tools load `AGENTS.md` by themselves; point any other one at
  it. Claude Code reads `CLAUDE.md`, which imports `AGENTS.md` and adds what is specific to it.
- **`.claude/skills/`** holds one procedure per recurring job (fix a bug, change the public API, add a package,
  write a changeset, open a pull request, verify before saying "done"), and **`.claude/agents/reviewer.md`** an
  independent reviewer. They are plain Markdown: other agents can read them too.

An agent writes faster than you review, so the review is the part that stays human. **You** still:

- read every line of the diff, and reject what you would not have written;
- check that each new test would fail without the fix, and asserts behavior, not that a mock was called;
- re-run the commands the agent says it ran (at least `pnpm run verify`), and ask what it did not run;
- check the changeset, the pull request title and description, and the `api/` diff, for accuracy;
- check that nothing private, and no credential, address or local path, went into a file.

An agent must never, and `AGENTS.md` says it in full: edit the `api/` reports by hand, edit generated output, weaken
a test or a gate to get green, mock what the test is about, push to `main`, bypass the hooks, publish or tag a
release, dismiss a security alert, or run a command that discards other people's work.

## Your first change

1. **Pick or open an issue**, and say you are taking it, so that nobody duplicates the work.
2. **Branch from the current `main`.** If you work from a fork, bring its `main` up to date with the upstream one
   first (GitHub's "Sync fork" button). The branch name is `<type>/<short-slug>`, with the same types as commits
   (`feat`, `fix`, `docs`, `chore`, `refactor`, `perf`, `test`, `build`, `ci`, `style`, `revert`):

   ```bash
   git fetch origin
   git switch -c fix/router-redos origin/main
   ```

   To work on several tasks at once, give each its own folder: `git worktree add ../<slug> -b <type>/<slug> origin/main`.
   It has no `node_modules` and no build output yet, so run `pnpm install` and `pnpm run build:ci` in it first.
3. **Write the change, and its test.** Each bug fix comes with a behavioural regression test: it fails before the fix
   and passes after, and uses real objects, not mocks of the thing under test. Docs-only changes need no test.
4. **Run the loop** from the root:

   ```bash
   pnpm --filter @stone-js/router test       # the tests of the package you touched
   pnpm --filter @stone-js/router lint       # lint, on src
   ```

   To repair lint findings in what you wrote, run `pnpm --filter @stone-js/router exec ts-standard --fix src`. The
   `lint:fix` script also rewrites the `tests/` folder, which lint and CI do not check, so it can change test files
   you never touched: if you use it, read its diff before you commit.

   If you touched what one package exports, or a name that a README or a page of the site shows, also run
   `pnpm run build:ci`, then `pnpm run api:check` (see [The public API](#the-public-api)).
5. **Record the change** with `pnpm changeset` if it is user-facing (see
   [Changesets](#changesets-required-for-anything-user-facing)).
6. **Commit**, with the hooks on. The header is a Conventional Commit of at most 100 characters, and every line of
   the body at most 100 characters:

   ```bash
   git add <the files you changed> .changeset/<your-changeset>.md
   git commit -m "fix(router): <what the change does>"
   ```

   Name the files you mean rather than using `git add .`: it keeps stray files out of the commit.

   The `pre-commit` hook lints the packages you touched (it takes a transient stash of your unstaged changes while
   it runs, which is normal) and `commit-msg` runs commitlint. Before a pull request, run `pnpm run verify`: it is
   the local version of most of the CI gate.
7. **Push your branch and open a pull request against `main`.** Never push to `main` directly. Describe what and why
   in the template, and link the issue with a `Closes #123` line.

Before you click "Create pull request":

- [ ] The title is a Conventional Commit (`fix(router): ...`): it becomes the squash commit on `main`.
- [ ] The branch is named `<type>/<slug>`.
- [ ] Exactly one `type:` label and one `area:` label (for example `type: bug` and `area: core`). CI requires at
      least one label. GitHub only lets collaborators set labels: if you cannot, say which two apply in the
      description and a maintainer adds them.
- [ ] A changeset, when the change is user-facing (`patch` while the version is 0.x).
- [ ] The API gate: `pnpm run api:check` passes after a fresh `pnpm run build:ci`, and `api/` is regenerated when
      an export changed.
- [ ] A behavioural test for every fix, and `pnpm --filter @stone-js/<pkg> test` and `lint` pass.
- [ ] Docs and README updated if the public API changed.

CI then runs the full gate (build, lint, typecheck, tests with coverage, API check, audit, website checks, smoke
test of built applications, SonarCloud). A maintainer is asked for review automatically. Answer review comments with
more commits on the same branch; the pull request is squashed when it is merged.

## Standards (non-negotiable)

- **ESM only** (`"type": "module"`), `"sideEffects": false`.
- **TypeScript strict**, lint **ts-standard** (no semicolons, 2-space indent, space before `(`).
- **Tests with Vitest**, behavioural (not mock-only). The CI gate is 90% coverage by default (a few packages set their own thresholds), but most packages sit at ~100%: aim for full coverage of what you touch.
- **Internal deps** (`@stone-js/*`) declared as **`workspace:*`**.
- **Decorators**: TC39 2023-11 at run time (`Symbol.metadata`), never `reflect-metadata`. A project's `tsconfig.json` still sets `experimentalDecorators: true`, for the type checker only: the published signatures are the legacy ones, on purpose. Tests run with `stone test`, or with `decoratorSemantics` from `@stone-js/testing/vitest` in your own Vitest config.
- **Both paradigms at parity**: anything expressible with a decorator must have an imperative `define*` counterpart, and vice versa.
- **Factories**: private/protected constructors + `static create()`.
- Keep the **core platform-agnostic**: no HTTP/CLI/browser vocabulary leaks into `@stone-js/core`.
- **Public text is English** and contains nothing private: no email address, account name, token or local path.

`AGENTS.md` lists all the principles and says which ones a check holds and which ones review holds.

## Commits & branches

- **Conventional Commits** (`feat:`, `fix:`, `chore:`...), enforced by commitlint. The **PR title** must be one too: it becomes the squash commit on `main`.
- **Branch names follow `<type>/<short-slug>`** (same types as commits), e.g. `docs/fix-api-count`, `fix/router-redos`. CI checks this on every PR, forks included.
- Work on a feature branch, open a PR against `main`. Never push to `main` directly.
- Link the issue your PR closes with a `Closes #123` line in the description.
- Each bug fix must come with a **behavioural** regression test (docs-only changes need none).

## Changesets (required for anything user-facing)

If your change affects a published package, record it:

```bash
pnpm changeset
```

The command asks which packages are impacted (type to filter, Space selects, Enter confirms), then which of them
get a major bump and which a minor bump (answer neither: press Enter twice, so the bump is `patch`), then for a
one-line summary, which lands in the changelogs. It writes a small file such as `.changeset/lovely-wolves-dress.md`:

```md
---
"@stone-js/router": patch
---

Describe what changed for a user, in one sentence.
```

Commit that `.changeset/*.md` file **with your code**. Releases are lockstep (`fixed`): all `@stone-js/*`
packages move to the same version together. CI does not check that a changeset exists, so the review does.

> **While the version is 0.x, always pick `patch` as the bump type**, including for new features. CI refuses
> any other bump. Minor and major bumps are coordinated by the maintainer (they are tied to the API-freeze
> milestones on the roadmap). If you are unsure, ask in the PR: it takes one comment to fix.

## The public API

Every name a package exports is listed, with its tier (`api`, `spi`, `internal`), under [`api/`](./api/README.md), and CI fails when the build and that list disagree. If you add, remove or rename an export, or a change in the documentation or a README moves a name between tiers, run `pnpm run build:ci && pnpm run api:report` and commit the result with your change, so a reviewer sees it as a line. What each tier promises is in [STABILITY.md](./STABILITY.md). Since 0.9.0 the API is frozen: only fixes, and additions that change no existing contract, are accepted; a change that breaks an application waits for the next major, so propose it first as an RFC in Discussions.

## Security

Please report vulnerabilities privately, see [SECURITY.md](./SECURITY.md). Do not open public
issues for security problems.

## Getting help

- **A usage question, or "is this the right approach?"**: [Discussions Q&A](https://github.com/stone-foundation/stone-js-framework/discussions), or [Discord](https://discord.gg/3g93ppqMGH) for a quick answer.
- **An API idea**: an Ideas / RFC thread, before the code.
- **A bug or a documentation mistake**: open an issue from one of the templates.
- **Stuck on the setup**: check that `node -v` prints 22.24.0 or newer and that `pnpm -v` matches the `packageManager` field of the root `package.json`. Rebuild with `pnpm build` after a pull. If `ts-standard` reports errors that a rebuild does not clear, it is a stale lint cache: run the command once with `XDG_CACHE_HOME=$(mktemp -d)` in front of it.
- **Stuck on a pull request**: ask in the PR itself; it takes one comment.
