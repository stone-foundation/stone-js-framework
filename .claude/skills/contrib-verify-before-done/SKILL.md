---
name: contrib-verify-before-done
description: Run the checks that prove a change is done before you say so, scoped to what you touched, with this repository's traps (build before test, a cold lint cache, a fresh build before the API check). Use it before every commit, before opening or updating a pull request, and whenever you are about to write "done" or "tests pass".
---

# Verify before you say it is done

A change is done when the checks below have run, on the final state of the files, and you can quote their results. "It compiles" and "the test I wrote passes" are not the checks. Every command runs from the repository root.

## Once per shell

- Node 22.24.0 or later (`nvm use` reads `.nvmrc`; CI installs that version and every `engines` field promises it). pnpm is pinned by `packageManager` in the root `package.json`: `corepack enable`.
- `pnpm install` after every pull or branch switch.
- A cold lint cache: `export XDG_CACHE_HOME=$(mktemp -d)`. A stale `ts-standard` cache reports errors ("Unexpected any") that a rebuild does not clear. Point the tool at an empty folder; never delete the shared cache.

## 1. The package you changed

1. Build it with everything it depends on: `pnpm --filter @stone-js/<pkg>... build`. Packages consume each other's `dist`, so a test, a lint or a type check on a package whose dependencies are not built fails on missing modules or, worse, passes against an old build. The trailing `...` means "this package and its workspace dependencies".
2. Test with coverage: `pnpm --filter @stone-js/<pkg> test:cvg`. The shared Vitest config (`vitest.config.base.mjs`) fails under 90% on statements, branches, functions and lines, and most packages sit near 100%: cover what you touched.
   A test that dies with "Test timed out in 5000ms" while the machine is busy (several agents, a build running) is not a finding until it fails alone: rerun that one file with `pnpm --filter @stone-js/<pkg> exec vitest run <file>`.
3. Lint: `pnpm --filter @stone-js/<pkg> lint`. It lints `src` only; `lint:fix` also covers `tests`.
4. Type-check the tests: `pnpm run typecheck:ci` (about half a minute after a build). Rollup only follows `src`, lint does not fail on a type error and Vitest strips types, so a test that stopped compiling is green everywhere else. A few packages are on a declared list of known failures in `scripts/typecheck-ci.mjs`: their error count may go down, never up.

## 2. What the change may have moved elsewhere

| You touched | Also run |
|---|---|
| an export, a README or docs page that cites a name, a starter | `pnpm run build:ci`, then `pnpm run api:check` (see `contrib-change-public-api`) |
| an `exports` map or a subpath | `pnpm run build:ci`, then `pnpm run check:exports` and `pnpm run check:dts` |
| `scripts/` | `pnpm run test:scripts` |
| `AGENTS.md`, `CLAUDE.md` or anything under `.claude/` | `pnpm run check:agents` |
| website content, snippets or app | `pnpm --filter @stone-js/website run check`, then `pnpm --filter @stone-js/website run test` (needs `pnpm run build:ci` first: the samples are type-checked against the built packages) |
| a low-level package (`core`, `pipeline`, `service-container`, `config`, `http-core`, `router`) or a lab application | `pnpm run test:ci`, `pnpm run test:lab` and `pnpm run smoke:ci` |
| a dependency or the lockfile | `pnpm run audit:ci` (needs the network) |

## 3. The whole gate

`pnpm run verify` chains lint, build, typecheck, API check, tests, audit, declarations check, script tests, agent files check and the smoke test of built applications. It takes minutes. It does not include `check:exports`, `test:lab` or the website checks, which CI runs as well, so run those yourself when they apply.

## 4. Commit

- Stage named paths: `git add <path> <path>`. Never `git add -A` or `git add .`.
- The hooks are part of the check: `commit-msg` runs commitlint (a conventional type, a lowercase subject, a header of at most 100 characters, every body line at most 100), `pre-commit` lints the workspace packages whose files you staged, `pre-push` runs `pnpm run audit:ci`. lint-staged keeps a transient internal stash while it runs; that is normal. Never pass `--no-verify`.

## Say what you ran

End with the commands you ran and their real results (counts, exit codes), and the ones you did not run and why. A check that only runs on GitHub (labels, the pull request title, SonarCloud) is "not run", not "passing".
