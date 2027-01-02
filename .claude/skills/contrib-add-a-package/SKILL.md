---
name: contrib-add-a-package
description: Add a new @stone-js/* package to the monorepo: the folder and manifest, membership of the fixed release group, the lockfile, browser stubs when it is Node-only, its API report, and the lists that enumerate published packages. Use it when a change creates a new stone-js-* folder with a package.json.
---

# Add a package

A new package is a new promise (`STABILITY.md`: "every published package is promised at parity", there is no experimental tier). API ideas start as a thread in Discussions (Ideas / RFC) before code, and the maintainer decides. The steps below make the repository accept the package.

## 1. The folder

- Folder `stone-js-<name>`, package `@stone-js/<name>`. (`stone-js/` alone is `@stone-js/create`, the scaffolder.) `pnpm-workspace.yaml` picks up every `stone-js-*` folder, nothing to register.
- Start from the closest sibling and copy its configuration, not its history: `stone-js-store` for an agnostic module, `stone-js-rate-limit` for one with a provider, decorators and a blueprint, `stone-js-node-http-adapter` for a Node-only package with browser stubs. Files a package has: `.gitignore`, `LICENSE`, `README.md`, `package.json`, `rollup.config.mjs`, `tsconfig.json`, `tsconfig.build.json`, `typedoc.json`, `vitest.config.ts` (one line: `createVitestConfig(import.meta.url)`), `src/`, `tests/`. Not copied: `CHANGELOG.md` (changesets writes it), `dist`, `docs` (TypeDoc output, never hand-edited), `coverage`, `node_modules`.
- `package.json`: the new `name`, the shared `version` (the one in `stone-js-core/package.json`), `repository.directory`, `"type": "module"`, `"sideEffects": false`, `"files": ["/dist"]`, `exports` with `types` and `default` under `.`, the same `scripts` as the sibling, `"engines": { "node": ">=22.24.0" }` (`scripts/engines-floor.test.mjs` fails on any other value). Internal dependencies are `workspace:*` (`workspace:^` in `peerDependencies`), never a fixed number. There is no `src/index.ts`: the build writes the entry point from every file under `src`.

## 2. The fixed release group

Add `"@stone-js/<name>"` to the `fixed` array of `.changeset/config.json`. The "Every published package is in the fixed group" step of `.github/workflows/pr-checks.yml` fails the pull request otherwise: a forgotten package would version on its own and drift off the shared line. A private package (`"private": true`) is not listed there.

## 3. Install, and commit the lockfile

`pnpm install` links the new package and rewrites `pnpm-lock.yaml`. Commit it: CI installs with `--frozen-lockfile`.

## 4. Browser stubs, if the package is Node-only

A package that reads files, spawns processes or opens sockets must never enter a browser bundle. Follow `stone-js-node-http-adapter` (and `stone-js-mcp-dev`, with its bundle test in `tests/browser/bundle.spec.ts`):

- `src/browser/**` holds inert stand-ins for the few names an application's own modules can reach, with the same types.
- `rollup.config.mjs` has two builds: `dist/index.js` from `src/**/*.ts` minus `src/browser/**` (`barrel: { exclude: ['browser/'] }`), and `dist/browser.js` from `src/browser/**/*.ts` alone. Its own input on purpose: excluding files from another build's input does not keep them out of a bundle, because Rollup follows imports.
- `package.json` `exports["."]` has a `browser` condition (types `./dist/index.d.ts`, default `./dist/browser.js`) before `default`.
- A test that resolves the package through `exports` with the `browser` condition, bundles it, and fails if the bundle reaches a Node builtin.

## 5. Tests and checks on the new package

```
pnpm --filter @stone-js/<name>... build
pnpm --filter @stone-js/<name> test:cvg
XDG_CACHE_HOME=$(mktemp -d) pnpm --filter @stone-js/<name> lint
```

`pnpm run typecheck:ci` finds the package on its own (any `stone-js-*` folder with a `tsconfig.json`) and type-checks its tests too. The coverage gate is 90%; aim for full coverage. Tests are behavioural.

## 6. The API report

`pnpm run build:ci`, then `pnpm run api:report`, and commit the new `api/<name>.api.txt` (one more per subpath). Until you do, `pnpm run api:check` says `no committed report at api/<name>.api.txt`. The README's code samples are part of what puts a name in the `api` tier (`contrib-change-public-api`), so show the names an application really uses.

## 7. The lists that enumerate published packages

A test reads the published packages and fails if a list forgets yours (observed: a new package makes `stone-js-mcp-dev/tests/knowledge.spec.ts` fail with "lists every published workspace package as a module, and nothing else").

- `stone-js-mcp-dev/src/knowledge.ts`: add the module (`package`, `summary`, `tier`). Required.
- `stone-js-mcp-dev/src/check/catalog.ts`: add the new `stone.<namespace>` key to `KNOWN_STONE_KEYS` when the module reads one (a test reads the framework's sources and fails on an unlisted namespace), and an entry of `MODULE_ACTIVATIONS` when it has a decorator and a blueprint (the same file).
- `stone-js-cli/src/create/Questionnaire.ts`: add the module to the list of modules the scaffolder offers (`@stone-js/create`) when it is one an application opts into.
- `stone-js-website/app/data/ecosystem.ts` (the facts) and `stone-js-website/app/views/ecosystem/i18n/en/ecosystem.json` (the one-line description): show it on the ecosystem page, with a documentation page under `stone-js-website/content/docs/en/`. Not enforced in that direction (the site check only fails on an entry that names a package that does not exist), so it is easy to forget.

## 8. The changeset

`contrib-write-a-changeset`: name the new package, `patch`, summary `feat(<name>): ...`. CI checks it in the same way as any other.

## Before you push

`contrib-verify-before-done`. For a new package it also means: `pnpm run api:check`, `pnpm --filter @stone-js/mcp-dev test`, `pnpm run test:scripts`, and the `pr-checks.yml` fixed-group loop on your machine:

```
for pkg in stone-js*/package.json; do jq -r 'select(.private != true) | .name' "$pkg"; done | while read -r name; do jq -e --arg n "$name" '.fixed[0] | index($n)' .changeset/config.json > /dev/null || echo "missing: $name"; done
```

No output means every published package is in the group.
