---
name: contrib-fix-a-bug
description: Fix a bug in an @stone-js/* package the way this repository expects: a behavioural test that fails first, the smallest fix, the checks, and a patch changeset. Use it when a report, an issue or a failing behavior needs a code fix; not for a security vulnerability (report that privately) and not for a docs-only correction.
---

# Fix a bug

## 0. Is it a vulnerability?

If the bug lets someone read, write or run what they should not, stop. Do not open a public issue or pull request with the details. Follow `SECURITY.md` (a private report through GitHub's security advisory form).

## 1. Find where it lives

- The repository map in `AGENTS.md` says which folder owns which behavior. Fix it in the package that owns it, not in a caller that works around it.
- `@stone-js/core` is platform-agnostic: no HTTP, CLI or browser vocabulary in it, and it depends only on `pipeline`, `service-container` and `config`. A fix that needs either belongs in another package. Dependencies between `@stone-js/*` packages are always `workspace:*`.
- Build what the package depends on, once: `pnpm --filter @stone-js/<pkg>... build` (packages consume each other's `dist`).

## 2. The test comes first, and it must fail

- Put it in the package's `tests/`, named for the behavior that is now true (for example `tests/regressions/boot-leaves-module-blueprints-untouched.spec.ts` in `stone-js-core`). Vitest picks up `tests/**/*.{test,spec}.?(c|m)[jt]s?(x)`.
- It is **behavioural**: real objects (a real container, blueprint, event, router), asserting what a caller observes. A test that only checks a mock was called proves nothing about the bug.
- Run only that file: `pnpm --filter @stone-js/<pkg> exec vitest run tests/<path>.spec.ts`. Do not pass the file to `pnpm --filter ... test`: some packages chain a second command after `vitest run` (`&& npm run test:types`), and the extra argument would go to that one.
- Read the failure. It must fail for the reason in the report. A test that passes before the fix reproduces nothing; a test that fails for another reason (a missing import, a build not done) is not the test yet.
- Decorated classes in a test: the published decorator signatures are the legacy ones, on purpose (a project's `tsconfig.json` sets `experimentalDecorators` for the type checker only), while the runtime is TC39 2023-11. Plain Vitest cannot run a decorated class. Add `esbuild: decoratorSemantics` from `@stone-js/testing/vitest` to the package's Vitest config with `mergeConfig`, as `stone-js-use-react/vitest.config.ts` does, or run the suite through `stone test`. Never reach for `reflect-metadata`.

## 3. The fix

- The smallest change that makes the test pass, in the owning package.
- Do not widen the public surface to fix a bug. If a name must be exported or changed, stop and use `contrib-change-public-api`.
- Both paradigms stay at parity: if the bug is in a decorator, check its `define*` counterpart, and the other way round. A factory, a class and a function form of the same thing share the behavior.
- Node-only code never reaches a browser bundle: a package that is Node-only has inert stubs in `src/browser` (see `contrib-add-a-package`).

## 4. Green, then the checks

1. The new test passes.
2. The whole package suite passes with the coverage gate: `pnpm --filter @stone-js/<pkg> test:cvg`.
3. If other packages depend on what you changed, run theirs too. `pnpm --filter "...@stone-js/<pkg>" test` selects the package and everything that depends on it (build first with `pnpm --filter "...@stone-js/<pkg>" build`), or run `pnpm run test:ci` for all of them.
4. `contrib-verify-before-done` for lint with a cold cache, type check and the rest.

## 5. Record it

- A changeset, `patch` (`contrib-write-a-changeset`). A fix is not a break, even when someone relied on the bug (`STABILITY.md`), but the changeset says what changed and says plainly when an application can see the difference.
- A conventional commit: `fix(<package>): <what is now true>`, lowercase subject, header at most 100 characters. The test and the fix go in the same pull request.
- The pull request: `contrib-open-a-pull-request`, with `Closes #<issue>` when there is one.
