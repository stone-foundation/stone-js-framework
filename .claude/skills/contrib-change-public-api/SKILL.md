---
name: contrib-change-public-api
description: Add, remove, rename or re-tier a public name of an @stone-js/* package, or change a documented signature, option, blueprint key or contract, and keep the checked-in API surface under api/ in step. Use it whenever a change touches what a package exports, what a README or the website cites, or what a third party implements.
---

# Change the public API

What is public, what each tier promises and how versions move are written in `STABILITY.md`. Read its "What is public" and "How semver applies" sections before you start: the rules depend on the version line (0.9.x is the freeze, 1.0 and later follow the semver table).

## What counts

A package's exports are not chosen one by one. Most packages re-export `utils`, `declarations` or `constants` wholesale (`dtsBarrel` in `rollup.config.base.mjs` writes `export * from` for every emitted declaration), so **any `export` you add in `src` is public API on the next release**. It appears as a line in `api/<package>.api.txt` with a tier. That is intended: the line is what makes it a reviewed decision. If a helper should not be reachable, do not export it.

Not tracked by the report: signatures and members. Changing a parameter, an option type or a member of an interface shows no line under `api/`, and it is still a change to the public API. Judge it yourself, and where the package has `types-tests/` with a `tsconfig.types.json` (run by `test:types`), add a case there.

## Steps

1. **Decide it is needed.** API ideas start as a thread in Discussions (Ideas / RFC) before code. A breaking change waits for the next major (`STABILITY.md`, "Proposing a breaking change"); from 0.9.0 to 1.0 only fixes, corrections that make behavior match the documentation or the types, removals of what is already `@deprecated`, and additions that change no existing contract are allowed.
2. **Change the code and its tests.** Both paradigms at parity: a decorator has a `define*` counterpart, a class form has a factory and a function form (a function form never receives the container). Behavioural tests.
3. **Build everything fresh.** `pnpm run build:ci`. The report is generated from each package's `dist`.
4. **See what moved.** `pnpm run api:check` prints one line per difference: `+` a new name, `-` a name that is gone, `~` a name that changed kind or tier. Nothing else is a surprise; anything else is a bug in your change.
5. **If the diff is what you intended**, write it: `pnpm run api:report`, then read `git diff api/` and commit it with the change. A reviewer sees the surface change as lines.
6. **Removing or renaming**: deprecate first. A `@deprecated` tag in the documentation that names the replacement and the version that deprecated it; the name keeps working, unchanged, for at least one minor release and is never removed in the release that deprecates it. The removal is listed in the release notes and in the migration guide of the release that makes it, as "Before: ..., After: ..." (`MIGRATION-0.9.md` is the guide of 0.9.0). A removal, or a name leaving the `api` tier, needs a changeset that says so.
7. **A subpath** (a new `exports` entry such as `./cli`): it needs a built declaration at the path the map names, and gets its own `api/<package>.<subpath>.api.txt`. Run `pnpm run check:exports` and `pnpm run check:dts` after the build.
8. **Document it** where a user reads it (the package README, the website page), and write the changeset (`contrib-write-a-changeset`). The tier of a name comes from the corpus as well as from the code, see below.

## Traps

- **Never run `pnpm run api:report` on a stale build.** After a branch switch, a rebase or a merge, `dist` describes old code, and a report written from it silently removes names the committed baseline correctly has. The script now refuses when a package's sources are newer than its build ("sources newer than their build"), but that is a comparison of file times: rebuild yourself after any change of branch. When `api:check` says a name was removed on code you did not touch, the baseline is right and your build is old: rebuild, do not regenerate.
- **Documenting a name promotes it.** A name that a website page, a package README, a starter or a lab application uses is `api`, whatever its author intended; a name another package of the repository imports is `spi`. Adding a code sample can move a line under `api/`, and removing the only citation can demote one. Ask why a name is where it is: `node scripts/api-report.mjs --why <Name>`; a tier summary: `node scripts/api-report.mjs --summary`. The rule is in the header of `scripts/api-report.mjs`.
- **One name cannot be both a value and a type across two files.** TypeScript drops an ambiguous `export *` name from the public types, and the build fails on it (`dtsBarrel`). Rename one of the two.
- **`api/` is code-owner territory.** The `/api/` rule in `.github/CODEOWNERS` asks the maintainer to review every change under it, so keep the diff to what the change caused.
