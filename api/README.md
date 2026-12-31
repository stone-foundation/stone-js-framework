# The public API surface, checked in

One file per published entry point, holding every name that entry point exports, sorted, with its tier and its kind. A package has one file for its main entry (`api/core.api.txt`) and one more for each subpath of its `exports` map that ships declarations (`@stone-js/testing/http` is `api/testing.http.api.txt`, `@stone-js/use-react/cli` is `api/use-react.cli.api.txt`). Generated from the built declarations, which is the artifact a consumer installs rather than whatever `src` happens to contain.

Each line reads `[tier]  kind  Name`, with the name last:

```
[api]       function  defineStoneApp
[spi]       interface IAdapter
[internal]  const     MIDDLEWARE_KEY
```

## The three tiers

What each tier promises to a consumer is written in [`STABILITY.md`](../STABILITY.md). What puts a name in one is a single deterministic rule, written in the header of [`scripts/api-report.mjs`](../scripts/api-report.mjs), with no symbol named in it:

- **api**: the name is cited by the documentation or by an application (the code of a page or a snippet of the site, a package README, a starter, a lab application), or it is something an application writes by design (a decorator, a `define*` helper, an error class, the shape of a configuration key, the `default` export of a subpath).
- **spi**: not `api`, but another package of the repository imports it from this one, or an `api` or `spi` declaration needs it to be named (a member, a parameter, a return type, a base type).
- **internal**: everything else. Reachable, listed, not promised.

Two consequences worth knowing. A tier is a product of the corpus as well as of the code: documenting a name in a page or a README promotes it, and removing the only citation of a name demotes it, so a documentation change can move a line here and the gate shows it. And the rule is deliberately generous (a documented `Page` promotes every `Page`), because promising a name that did not need it is the cheap mistake.

To see how the names fall into the tiers, or why one name is where it is:

```sh
node scripts/api-report.mjs --summary
node scripts/api-report.mjs --why Hook
```

## Why it is committed

Fifty of the fifty-one published packages re-export a `utils`, `declarations` or `constants` module wholesale, across 702 `export *` lines. So the public API is not a decision. A helper added to `utils.ts` on a Tuesday is public API on Friday's release, and after the API freeze it is frozen public API for the life of the major, without anyone having chosen it or reviewed it.

Checking the surface in changes that. Adding a public export becomes a visible line in a pull request, reviewed like any other change, and removing one becomes impossible to do by accident.

## Working with it

```sh
pnpm run build:ci      # the reports come from dist
pnpm run api:report    # regenerate
pnpm run api:check     # fail when the build no longer matches what is committed
```

`api:check` prints one line per difference: `+` a name that is new, `-` a name that is gone, `~` a name that moved from one tier to another or changed kind. A name that appears without a line in the committed file fails the check as well, so nothing is ever unclassified. It also fails when a subpath is declared in `exports` and has no built declaration, or when a report file has no entry point behind it any more.

The script itself is tested by `pnpm run test:scripts` (a fixture repository in a temporary folder, one test per rule).

`api:report` refuses to run when a package's sources are newer than its build, because a report read
from a stale `dist` describes a surface that no longer exists: after a branch switch, a rebase or a
merge it silently **removes names the baseline correctly had**. When `api:check` reports a name as
removed on code you did not touch, the committed baseline is right and your build is old: rebuild
rather than regenerate.

`api:check` runs in CI after the build, and inside `pnpm run verify`.

When a pull request legitimately changes the surface, run `pnpm run api:report` and commit the result alongside the change. A removal is breaking: it needs a changeset that says so.

## What it does not track

Signatures. The accident this guards against is a name becoming public without a decision, and the kind is enough to catch a value quietly becoming a type. Tracking signature drift needs a full API extractor and a configuration per package; it can be added later without changing what is written here.

Members, either: a class gaining or losing a method is not a line here, only the class itself is.

And a name that is legitimately **both** a value and a type (declaration merging in one file) is reported under a single kind, because the checker resolves it to one symbol. That was how `@NotificationChannel` and `@JobHandler` hid: each looked like a plain `interface` in this report while the decorator of the same name had silently left the public types. The build now refuses that shape outright, in `dtsBarrel`, so the report no longer has to catch it.
