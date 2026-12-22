# Stability policy

**Status: draft, written for the 0.9.0 API freeze.** It becomes binding when the maintainer accepts it and 0.9.0 ships. Until then it describes the intended rules and is open to change. Tracked in [#246](https://github.com/stone-foundation/stone-js-framework/issues/246).

This document says what you can rely on across Stone.js versions, and what you cannot. It covers every package published under `@stone-js/*`.

## What is public API

A change to anything in this section is a change to the public API, and the rules in the next section apply to it.

1. **The exports of a package entry point.** The names a package exports are listed, with their kind, in `api/<package>.api.txt`. Those files are generated from the built declarations, committed, and verified in CI (`pnpm run api:check`). From the freeze on, a name is public if and only if it is listed there, so adding or removing one is always a visible line in a reviewed pull request. See [`api/README.md`](./api/README.md).
2. **The signatures and types of those names.** The report tracks names and kinds, not signatures. That is a limit of the tool, not of the promise: changing a signature is a change to the public API even though the report does not show it.
3. **The `stone.*` blueprint keys that are documented.** Their name, type, meaning and default are public. A key that is not documented is internal and may change in any release.
4. **The contracts you implement.** An adapter, a driver or a store that a third party writes (a cache store, a rate-limit limiter, a broadcaster and the like) is public as an interface. These break differently from a function signature, because the breakage lands in someone else's code.
5. **Decorators and `define*` helpers**: their names, the forms they accept (class, factory, function), and their options. Both paradigms, declarative and imperative, are covered at parity.
6. **The command line**: the `stone` commands, their flags, and their exit status.

## What is not public API

- Deep imports into `dist` or `src`. Only a package's entry points and the subpaths declared in its `exports` map are public.
- Names that are reachable but not listed in `api/`.
- Code generated into `.stone/`.
- The text of error messages and log output.
- The laboratory applications and the starters' internals. Starters are templates you copy, not an API you depend on.
- Anything the documentation calls internal.

## How semver applies

**Before 0.9.0.** The 0.8 line is a public beta. Every release is a patch release, and each one may fix behavior. A changeset that declares anything but `patch` is refused by CI unless its pull request carries the `release: intentional bump` label, because one minor in the group would version every package to the next major.

**From 0.9.0 to 1.0.** The surface stops moving. The only changes allowed are bug fixes and the removal of things already marked `@deprecated`.

**From 1.0.** [Semantic Versioning](https://semver.org) applies to everything listed above:

| Kind of change | Release |
|---|---|
| Removing or renaming a public name, key, option, command or flag | major |
| Narrowing what an option or parameter accepts, or adding a required one | major |
| Adding a required member to an interface a third party implements | major |
| Changing a documented default, or a documented exit status | major |
| Raising the minimum supported runtime | major |
| Adding an export, an optional option, an optional member, a key, a module | minor |
| Making behavior match what the documentation or the types already say | patch |

**The group shares one version.** The packages in the `fixed` group of [`.changeset/config.json`](./.changeset/config.json) are released together under one number, so one package's breaking change versions all of them. Breaking changes are therefore batched into a major release rather than spread out.

**A fix is not a break, even when someone relied on the bug.** If a behavior contradicted the documentation or the types, correcting it is a patch. We do not hide those: the changeset says what changed, and says plainly when the change is visible.

**Security.** When no compatible fix exists, a security fix may break. The advisory and the release notes say so.

## Deprecation

An export, key, option or command that is going away is marked first:

- A `@deprecated` tag in its documentation, naming the replacement and the version that deprecated it. The tag reaches the `.d.ts`, so editors show it.
- It keeps working, unchanged, until the next major release.
- Its removal is listed in the release notes and in the migration guide.

## Supported runtimes

The runtimes a package supports are the ones in its `engines` field and in the platform matrix of the [roadmap](./ROADMAP.md). Dropping support for a runtime version is a major change, except when that version has reached end of life upstream.

## Proposing a breaking change

Open an RFC in [Discussions](https://github.com/stone-foundation/stone-js-framework/discussions). Before 0.9.0 an accepted break is added to the breaking-changes checklist ([#248](https://github.com/stone-foundation/stone-js-framework/issues/248)), with one sentence saying what to write instead. After 0.9.0 it waits for the next major.
