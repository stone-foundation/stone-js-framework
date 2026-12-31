# Stability policy

This document says what you can rely on across Stone.js versions, and what you cannot. It covers every package published under `@stone-js/*`, for applications written in JavaScript and in TypeScript alike. It binds from the 0.9.0 release, which is the API freeze.

Three companion documents sit beside it:

- [`MIGRATION-0.9.md`](./MIGRATION-0.9.md): what 0.9.0 changed for an application written against 0.8, one sentence each, before and after.
- [`PILOT-FEEDBACK.md`](./PILOT-FEEDBACK.md): what the first real application reported, and the verdict on each entry.
- [`api/README.md`](./api/README.md): the checked-in list of every exported name, with its tier.

## What is public

A change to anything in this list is a change to the public API, and the rules further down apply to it.

1. **The exports of a package entry point, and of every subpath its `exports` map declares** (`@stone-js/testing/http`, `@stone-js/use-react/cli`, `@stone-js/i18n/react`). Each one has its own file under `api/`, generated from the built declarations, committed, and verified in CI (`pnpm run api:check`). Each name in it carries a tier (below). A name is public if and only if it is listed there, so a public name never appears or moves without a reviewed line in a pull request.
2. **The signatures and types of those names.** The report tracks names, kinds and tiers, not signatures. That is a limit of the tool, not of the promise: changing a signature is a change to the public API even though the report does not show it.
3. **The `stone.*` blueprint keys that are documented.** Their name, type, meaning and default are public. A key that is not documented is internal and may change in any release.
4. **The contracts you implement.** An adapter, a driver or a store that a third party writes (a cache store, a rate-limit limiter, a broadcaster, a cloud-file driver, a policy, a resource) is public as an interface, with its lifecycle: when it is built, how often, with what. These break differently from a function signature, because the breakage lands in someone else's code.
5. **Decorators and `define*` helpers**: their names, the forms they accept (class, factory, function), and their options. Both paradigms, declarative and imperative, are covered at parity. The options of a route, declared on a definition or on a decorator, are type-checked the same way.
6. **The shape of what a package produces, when the documentation shows it**: the body of an error response, the document `@stone-js/openapi` writes, the tools `@stone-js/mcp` exposes, the files `stone export` writes and the markers inside them (`%printUrls%` and its siblings, documented in the CLI reference).
7. **The `name` of an error class, and its `code` and status when it carries them.** A handler is registered by error name, so the name is a key. The text of the message is not part of this.
8. **The command line**: the `stone` commands, their flags, and their exit status.

Every published package is promised at parity. There is no experimental tier: a package that is not ready is not published, and the mobile packages (`@stone-js/use-react-native`, `@stone-js/react-native-adapter`) are inside the promise like the others.

## The three tiers

Every name in `api/` is in one tier. The tier is not assigned by hand: it comes from one deterministic rule, written in the header of [`scripts/api-report.mjs`](./scripts/api-report.mjs) and tested, so two people running it on the same code get the same answer, and nobody can promote a name by omission.

| Tier | What it is | What is promised |
|---|---|---|
| **api** | A name an application uses: cited by the documentation, a package README, a starter or an example application, or one of the things an application writes by design (a decorator, a `define*` helper, an error class, the shape of a configuration key, the default export of a plugin subpath). | Semver, fully. It changes incompatibly only in a major release, after a deprecation. |
| **spi** | A name that packages and third parties extend and plug into, but that an application does not call: the interfaces behind a contract, the base classes and mixins, the hooks, the types a public declaration needs in order to be named. | Promised, with the notice of one minor version: it is marked `@deprecated` with its replacement for at least one minor release before it changes. It is never changed silently. |
| **internal** | The rest: the plumbing (`Meta*`, `Set*`, `*_KEY`, the blueprint middleware), what a build output happens to reach, the generated `.stone/` directory, `dist`. | Nothing. It is listed because it is reachable, not because it is public. It may change in any release, patch included. |

Three things follow from how the rule works:

- **Documenting a name promises it.** A name that a page of the site, a README or a starter uses is `api`, whatever its author intended. That errs on the side of promising more, which is the cheap side to be wrong on. To stop promising a name, stop using it in what is documented, and the line in `api/` moves, visibly.
- **A name moving between tiers is a reviewed line.** `pnpm run api:check` fails when a name appears, disappears, changes kind or changes tier, so a pull request that changes what is promised shows it.
- **`internal` is a statement, not a removal.** The names stay exported for now: turning a wholesale `export *` into named exports is a build change of its own, and is planned for after 1.0 ([`ROADMAP.md`](./ROADMAP.md)). Until then, an `internal` name is one you can import and should not.

When a Stone.js package re-exports the names of a dependency (`@stone-js/authz` re-exports the CASL essentials, `Ability`, `ForbiddenError`, `defineAbility` and the like, so that one import is enough), the name is ours and its behavior is the library's. Its semver is the library's, and the range we accept is in `package.json`.

## How semver applies

**Until the freeze.** The 0.8 line is a public beta. Every release is a patch release, and each one may fix behavior. A changeset that declares anything but `patch` is refused by CI unless its pull request carries the `release: intentional bump` label, because one non-patch changeset anywhere in the group would move every package at once.

**0.9.0 is cut by hand, once.** The packages of the `fixed` group in [`.changeset/config.json`](./.changeset/config.json) are released together under one number, so a break in one package versions all of them. The version of the freeze release is therefore a decision and not the arithmetic of a changeset: a `major` changeset in that group would put every package at 1.0.0. The breaking changes that are going to happen are all made before it, and are listed in [`MIGRATION-0.9.md`](./MIGRATION-0.9.md).

**From 0.9.0 to 1.0.** The surface stops moving. The only changes allowed are bug fixes, corrections that make behavior match what the documentation or the types already say, and the removal of things already marked `@deprecated`. Additions are allowed when they change no existing contract.

**From 1.0.** [Semantic Versioning](https://semver.org) applies to every `api` name and to everything listed above:

| Kind of change | Release |
|---|---|
| Removing or renaming a public name, key, option, command or flag | major |
| Narrowing what an option or parameter accepts, or adding a required one | major |
| Adding a required member to an interface a third party implements | major |
| Changing a documented default, or a documented exit status | major |
| Raising the minimum supported runtime | major |
| Adding an export, an optional option, an optional member, a key, a module | minor |
| Making behavior match what the documentation or the types already say | patch |

`spi` names follow the same table, with the notice described above: what would be a major change to an `api` name is announced one minor release ahead for an `spi` name. `internal` names are outside the table.

**A fix is not a break, even when someone relied on the bug.** If a behavior contradicted the documentation or the types, correcting it is a patch. We do not hide those: the changeset says what changed, and says plainly when the change is visible.

**Security.** When no compatible fix exists, a security fix may break. The advisory and the release notes say so.

## Deprecation

A name, key, option or command that is going away is marked first:

- A `@deprecated` tag in its documentation, naming the replacement and the version that deprecated it. The tag reaches the `.d.ts`, so editors show it. A deprecation without a named replacement is not a deprecation, it is a removal, and is treated as one.
- It keeps working, unchanged, for at least one minor release. It is never removed in the release that deprecates it.
- A removal is listed in the release notes, and in the migration guide of the release that makes it, in the form "Before: ..., After: ...".

## Supported runtimes

The runtimes a package supports are the ones in its `engines` field and in the platform matrix of the [roadmap](./ROADMAP.md). Raising the minimum is a major change, except when the version dropped has reached end of life upstream.

## What is not public

- Deep imports into `dist` or `src`. Only a package's entry points and the subpaths declared in its `exports` map are public.
- Everything in the `internal` tier of `api/`.
- Code generated into `.stone/`.
- The text of error messages and log output, and the level at which an event is logged.
- The example applications and the starters' internals. Starters are templates you copy, not an API you depend on.
- The generated documentation under each package's `docs/`, which is rebuilt on every build.
- Anything the documentation calls internal.

## Proposing a breaking change

Open an RFC in [Discussions](https://github.com/stone-foundation/stone-js-framework/discussions). Before 0.9.0 an accepted break is added to the breaking-changes list ([#248](https://github.com/stone-foundation/stone-js-framework/issues/248)) and to [`MIGRATION-0.9.md`](./MIGRATION-0.9.md), with one sentence saying what to write instead. After 0.9.0 it waits for the next major.
