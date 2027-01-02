# Driving the Stone.js monorepo

> A practical guide to understand and drive the monorepo yourself, without being an expert.
> Audience: contributors and maintainers. Language: English. Everything is shown on the command line.
> The map of the packages and the rules agents follow are in [`AGENTS.md`](./AGENTS.md); the contributor checklist
> is in [`CONTRIBUTING.md`](./CONTRIBUTING.md).

---

## Node version

The **tooling** of this monorepo requires Node **>= 22.24.0**. The version is pinned in `.nvmrc` and installed by
every CI job, so a green pipeline means the declared floor is the one that was tested. Use any Node version manager
that reads `.nvmrc` (nvm or fnm, for example).

It is also the floor of the framework: **every `package.json` (the published packages, the root, the CLI, the
starters and the lab applications) declares `engines.node >= 22.24.0`**, and the badge in the root `README.md` shows
it. `pnpm run test:scripts` fails when one of them disagrees with `.nvmrc`. What CI tests is therefore exactly what is
promised to users, and older Node versions are out of support.

The floor is 22.24.0 because earlier Node versions carry vulnerabilities published in the security bulletins of
October, November and December 2026 (HTTP/2, TLS, crypto). 22.24.0 is the release of the 22 line that fixes them all
as of 21 December 2026. A workstation or a CI container below that floor runs tooling code on a vulnerable Node:
update it.

## 1. What is a monorepo, here?

Before: about 18 separate git repositories, one per module (`@stone-js/core`, `@stone-js/router`, ...).

Now: **one git repository** (`stone-foundation/stone-js-framework`) that holds every module as a **plain folder**
(`stone-js-core/`, `stone-js-router/`, ...). They are not git submodules: they are ordinary folders versioned in the
same repository. 54 of them are published to npm; the website and the lab are private.

Why it is better:

- **One version for everything** (lockstep): when we publish, every package moves to the same version (for example
  0.9.0). No more `core@0.2` against `router@0.8` incompatibilities.
- **Atomic changes**: a change touching `core`, `router` and `cli` is **one pull request**, tested together.
- **One CI, one SonarCloud project, one lint setup**: less to maintain.
- **Automatic internal links**: `router` uses `core` straight from disk, without publishing to npm to try a change.

## 2. The tools that make the monorepo work

| Tool | Role in one sentence | Config file |
|---|---|---|
| **pnpm** (workspaces) | Installs the dependencies **once** for the whole monorepo and **links the internal packages to each other** without publishing them. | `pnpm-workspace.yaml`, `.npmrc` |
| **Changesets** | Manages **versions** and **publishing**: you describe your change, it computes the version and publishes to npm. | `.changeset/config.json` |
| **Turborepo** (turbo) | Declared, but **not used** by the scripts or by CI (see 2.2). | `turbo.json` |

### 2.1 pnpm: the glue

`pnpm-workspace.yaml` declares which folders are packages:

```yaml
packages:
  - 'stone-js'          # @stone-js/create, the scaffolder
  - 'stone-js-*'        # every module, the starters and the website
  - '!stone-js-docs'    # a leftover: there is no such folder any more
  - '!stone-js-lab'     # the lab folder itself is not a package...
  - 'stone-js-lab/apps/*'   # ...but each of its applications is
```

The lab applications are workspace members so that they resolve the framework packages through `workspace:*`, which
makes them the place where the packages are used the way an application uses them.

`.npmrc` sets `link-workspace-packages=true` and `prefer-workspace-packages=true`, so when `router` declares
`"@stone-js/core": "workspace:*"`, pnpm **links the local folder** instead of downloading from npm. The `workspace:`
protocol is rewritten into a real version when the package is published. `dedupe-peer-dependents=true` keeps a single
resolved instance of `@stone-js/core`: two instances break `Symbol.metadata` lookups.

> ⚠️ Golden rule: **every internal dependency** (`@stone-js/*`) is declared as `workspace:*` (in `dependencies` or
> `devDependencies`), or `workspace:^` in `peerDependencies`, which is published as `^x.y.z`. Never a fixed number.

### 2.2 Turborepo: declared, not used

`turbo.json` describes `build`, `test`, `lint` and `doc` tasks and their dependencies, but no root script and no CI
job calls turbo. Builds run with `pnpm -r` (recursive, topological order) because turbo raced the emit of the per-file
declarations: a dependent package could build before `@stone-js/core` had its `dist`, and failed with "Cannot find
module '@stone-js/core'". Do not move the scripts to turbo without solving that first.

With pnpm, `--filter` does what turbo's `^build` did: `pnpm --filter @stone-js/router... build` builds `router` after
its internal dependencies.

### 2.3 Changesets: the releaser

A "changeset" is a small Markdown file that says: "I changed these packages, as `patch`, `minor` or `major`, and here
is why". At release time changesets adds them all up, computes the new version, updates the `CHANGELOG.md` files and
publishes.

Here the mode is **`fixed`** (lockstep): every `@stone-js/*` package moves **together** to the same version. It is
declared in `.changeset/config.json` (the `"fixed"` block, which lists the 54 published packages). The website and
the `@stone-js/lab-*` applications are in its `"ignore"` list.

## 3. Daily commands

All of them run **from the root** of the monorepo.

```bash
# 1. Install and link everything (once, and after each pull that changes a lockfile)
pnpm install

# 2. Build, in dependency order
pnpm run build:ci
#   ...the published packages (what CI builds, what tests need, what the API report reads)
pnpm build
#   ...everything, the website, the lab and the starters included. It also rewrites the tracked file
#   stone-js-website/app/version.ts (the site's version label): do not commit that change.
pnpm --filter @stone-js/router... build
#   ...or one package and its dependencies

# 3. Test
pnpm test
pnpm --filter @stone-js/router test           # one package
pnpm --filter @stone-js/router test:cvg       # with coverage

# 4. Lint
pnpm lint
pnpm --filter @stone-js/cli lint:fix          # fix automatically (also rewrites tests/, which lint does not check)

# 5. Run a script in one package
pnpm --filter @stone-js/core <script>

# 6. The whole local gate, before a pull request
pnpm run verify
```

> `--filter @stone-js/router...` (dots **after**) selects the package **and** everything it depends on.
> `--filter ...@stone-js/core` (dots **before**) selects `core` **and** everything that depends on it.

`pnpm run verify` chains lint, build, typecheck, the API check, the tests with coverage, the security audit, the
declaration check, the tests of `scripts/` and the smoke test of the lab applications. The root scripts are all
listed in `package.json`; the checks of CI are named in [`AGENTS.md`](./AGENTS.md).

## 4. Record a change and prepare a release

```bash
# 1. You wrote something. Describe the change:
pnpm changeset
#   -> choose the impacted packages and the bump type, write a summary.
#   -> this creates a file in .changeset/ (commit it with your code).

# 2. When the version is cut (done by CI, or by hand):
pnpm run version-packages
#   -> applies every changeset: version bumps, CHANGELOG updates, and the version of the
#      @stone-js/* ranges pinned in the starters (the sync-external-versions script).

# 3. Publish to npm (normally through CI):
pnpm release
#   -> cleans, builds the published packages (build:ci), then runs `changeset publish`.

# 4. After publishing: the monorepo starter has its own lockfile.
cd stone-js-starters/monorepo-declarative && pnpm install --lockfile-only
#   -> `pnpm run version-packages` rewrites the package.json files of the starters, but not this
#      lockfile: the new versions only exist on npm once published. Commit the regenerated lockfile.
#      The version-sync script itself is tested by `pnpm run test:scripts` (CI).
```

In `fixed` mode **one changeset is enough** to move everything to the next version.

Internal `peerDependencies` are `workspace:^` (published as `^x.y.z`), and `.changeset/config.json` carries
`onlyUpdatePeerDependentsWhenOutOfRange`. Without it, a `minor` changeset on one package made all of its peer
dependents go up by a `major`, and the `fixed` group spread that `major` to all 54 packages (1.0.0 in one release).
That is also why CI refuses any changeset that is not `patch` on a 0.x version, and why the 0.9.0 version was cut by
hand, once: the changesets of every batch were consumed in the same pull request, then the 54 versions were set to
`0.9.0`.

## 5. Add a new package to the monorepo

1. Create a folder named `stone-js-<name>` and give it the scaffolding of a small existing package (for example
   `stone-js-rate-limit`): `package.json`, `rollup.config.mjs`, `tsconfig.json`, `tsconfig.build.json`,
   `typedoc.json`, `vitest.config.ts`, `LICENSE` and `.gitignore`, with `src/` and `tests/` of your own. In
   `package.json` set `name` (`@stone-js/<name>`), `description`, `keywords` and `repository.directory`, keep
   `"type": "module"`, `"sideEffects": false` and `engines.node`, and declare internal dependencies as `workspace:*`
   (`workspace:^` for peers). `CHANGELOG.md` is written by changesets: do not create it.
2. Go back to the root and install, so pnpm links the package (commit the updated `pnpm-lock.yaml`):

```bash
pnpm install
```

The `stone-js-*` glob of `pnpm-workspace.yaml` picks the folder up automatically, and lint-staged, `build:ci`,
`lint:ci` and the SonarCloud coverage glob follow the folder name. Three more things are required:

- Add the package to the `"fixed"` block of `.changeset/config.json`. CI fails the pull request when a published
  package is missing from it, because it would version on its own.
- Build it, then run `pnpm run api:report` and commit the new `api/` files: `pnpm run api:check` fails on a package
  whose surface is not checked in.
- Add it to the package tables of the root `README.md` (a convention, nothing checks it).

## 6. Conventions shared by every module

- **ESM only** (`"type": "module"`), **`"sideEffects": false`** (tree-shaking).
- Strict TypeScript, lint with **ts-standard**, tests with **Vitest**, build with **Rollup**. The coverage gate is in
  `vitest.config.base.mjs` (90 % by default); a few packages set their own thresholds in their `vitest.config.ts`, and
  most sit near 100 %.
- Internal dependencies are **`workspace:*`**.
- **Private or protected constructors plus `static create()`**.
- **Conventional** commits (commitlint).
- ⚠️ `docs/` in each module is the TypeDoc output, **deleted by each build** (`rimraf docs`). Never keep durable
  content there.
- ⚠️ Stale declarations: `rollup.config.base.mjs` writes `dist/index.d.ts` as a barrel of the per-file declarations
  and keeps off it any declaration whose source was deleted, with a warning. If you see that warning, remove the
  package's `dist` (`pnpm --filter @stone-js/<pkg> clean`) and build again.
- ⚠️ `npm pack` **never ships a `.gitignore`**. The starter packages (`stone-js-starters`, `stone-js-blog-starters`)
  ship it under the name `_gitignore`: `prepack` copies it next to the original
  (`scripts/stage-starter-gitignore.mjs stage`), `postpack` removes the copy, and `materializeStarter`
  (`@stone-js/cli`) gives it its name back when the project is created. The root `.gitignore` ignores `_gitignore`,
  so an interrupted pack leaves nothing visible to git. Never commit a `_gitignore`.

## 7. CI and Sonar

- **`.github/workflows/ci.yml`**: on every pull request and every push to `main`, one Build job, then in parallel
  Lint, Typecheck, Test (with coverage, plus the lab application tests), Website (checks and code samples) and Smoke
  (built applications), then SonarCloud. The Build job also runs the security audit, the declaration and `exports`
  checks, the API check and the tests of `scripts/`. Each gate is named in [`AGENTS.md`](./AGENTS.md).
- **`.github/workflows/pr-checks.yml`**: the governance of a pull request: branch name, at least one label, a
  Conventional Commit title, `patch`-only changesets on a 0.x version, and every published package in the `fixed`
  group.
- **`.github/workflows/release.yml`**: on `main`, the Changesets action opens or updates a "chore(release): version
  packages" pull request; when it is merged, the packages are built and published to npm with provenance.
- **`.github/workflows/deploy-website.yml`**: builds the site against the built packages and deploys it to GitHub
  Pages.
- **SonarCloud**: **a single project** (`stone-foundation_stone-js-framework`), configured in
  `sonar-project.properties`. The coverage of every module is aggregated from the `lcov.info` files.

Publishing and the SonarCloud analysis use secrets that the maintainers hold. A contributor never needs them, and a
pull request from a fork runs without them.

## 8. Where to find what

- **Public overview**: [`README.md`](./README.md).
- **Contributing, with or without an agent**: [`CONTRIBUTING.md`](./CONTRIBUTING.md).
- **Map, commands and rules for agents**: [`AGENTS.md`](./AGENTS.md) (Claude Code reads [`CLAUDE.md`](./CLAUDE.md),
  which imports it).
- **What is public API and how semver applies**: [`STABILITY.md`](./STABILITY.md) and [`api/`](./api/README.md).
- **Security**: [`SECURITY.md`](./SECURITY.md).
- **Where the project is going**: [`ROADMAP.md`](./ROADMAP.md).
