# Contributing to Stone.js

Thanks for your interest in improving Stone.js! This is a **monorepo**: every `@stone-js/*`
package lives here and is released together. Read [MONOREPO.md](./MONOREPO.md) for the full
tooling guide; this file is the short contributor checklist.

## Where to start

- **New here?** Pick a [`good first issue`](https://github.com/stone-foundation/stone-js-framework/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22): each one comes with context, file pointers, and acceptance criteria.
- **Wondering where the project is going?** See the [roadmap](./ROADMAP.md).
- **Questions?** Ask in [Discussions Q&A](https://github.com/stone-foundation/stone-js-framework/discussions) or on [Discord](https://discord.gg/3g93ppqMGH). **API ideas?** Open a thread in Ideas / RFC before writing code: it saves everyone time.
- **Building something with Stone.js?** Tell us in Show and tell; real-world feedback is the most valuable contribution you can make.

## Prerequisites

- **Node.js** >= 22.24.0 (the floor of the whole framework, pinned in `.nvmrc`; every package declares `engines.node >= 22.24.0`)
- **pnpm** (the repo pins its version via `packageManager`; run `corepack enable` once).

## Setup

```bash
git clone https://github.com/stone-foundation/stone-js-framework.git
cd stone-js-framework
pnpm install          # installs everything and links internal packages
pnpm build            # first full build (cached afterwards)
```

## Development loop

```bash
pnpm --filter @stone-js/<pkg> test        # test one package
pnpm --filter @stone-js/<pkg> test:cvg    # with coverage
pnpm --filter @stone-js/<pkg> lint:fix    # auto-fix lint
pnpm build                                # build all (incremental)
```

## Standards (non-negotiable)

- **ESM only** (`"type": "module"`), `"sideEffects": false`.
- **TypeScript strict**, lint **ts-standard** (no semicolons, 2-space indent, space before `(`).
- **Tests with Vitest**, behavioural (not mock-only). The CI gate is 90% coverage, but most packages sit at ~100%: aim for full coverage of what you touch.
- **Internal deps** (`@stone-js/*`) declared as **`workspace:*`**.
- **Decorators**: TC39 2023-11 at run time (`Symbol.metadata`), never `reflect-metadata`. A project's `tsconfig.json` still sets `experimentalDecorators: true`, for the type checker only: the published signatures are the legacy ones, on purpose. Tests run with `stone test`, or with `decoratorSemantics` from `@stone-js/testing/vitest` in your own Vitest config.
- **Both paradigms at parity**: anything expressible with a decorator must have an imperative `define*` counterpart, and vice versa.
- **Factories**: private/protected constructors + `static create()`.
- Keep the **core platform-agnostic**: no HTTP/CLI/browser vocabulary leaks into `@stone-js/core`.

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

Pick the impacted packages and write a clear summary. Commit the generated
`.changeset/*.md` file **with your code**. Releases are lockstep (`fixed`): all `@stone-js/*`
packages move to the same version together.

> **Until 1.0.0, always pick `patch` as the bump type**, including for new features.
> Minor and major bumps are coordinated by the maintainer (they are tied to the API-freeze
> milestones on the roadmap). If you are unsure, ask in the PR: it takes one comment to fix.

## The public API

Every name a package exports is listed, with its tier (`api`, `spi`, `internal`), under [`api/`](./api/README.md), and CI fails when the build and that list disagree. If you add, remove or rename an export, or a change in the documentation or a README moves a name between tiers, run `pnpm run build:ci && pnpm run api:report` and commit the result with your change, so a reviewer sees it as a line. What each tier promises is in [STABILITY.md](./STABILITY.md). A change that breaks an application also gets a line, before and after, in [MIGRATION-0.9.md](./MIGRATION-0.9.md) until 0.9.0 ships.

## Security

Please report vulnerabilities privately, see [SECURITY.md](./SECURITY.md). Do not open public
issues for security problems.
