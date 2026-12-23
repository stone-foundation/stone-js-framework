---
"@stone-js/starters": patch
---

fix(starters): Vitest 5 replaces the 4.0.x hold, so `npm audit` in a fresh project finds no Vitest advisory

The previous change held `vitest` and `@vitest/coverage-v8` at `~4.0.18` because npm 10 could not install 4.1.x. That range carries three advisories fixed in later releases: GHSA-5xrq-8626-4rwp (critical, the Vitest UI server) and GHSA-82fw-gwwq-j7x9 and GHSA-qxg6-89mg-rqv8 (moderate, mock registration over a dev-server WebSocket). `npm audit` in a project scaffolded from a starter was red from the first install (`npm audit --omit=dev` was not, because Vitest is a development dependency). The fifteen npm starters now declare `~5.1.2` for both packages, and the hold described in the previous entry no longer applies.

**Why 5.1.2, and why a tilde.** npm 10.9.4, the npm of Node 22.22.1, fails with `Cannot read properties of null (reading 'edgesOut')` while resolving every 4.1.x release and every 5.x release before 5.1.2, and it fails the same way on 5.2.0-beta.3. npm 10.9.9, the npm of Node 22.24.0, fails on the ones tried there (4.1.12, 5.0.5, 5.1.0, 5.1.1). 5.1.2 is the first 5.x release that both resolve. The crash is in npm's peer dependency resolution and depends on the shape of the dependency graph, so a wider range such as `^5.1.2` would break `npm install` for a new project the day 5.2.0 is published. The tilde keeps the patch releases and stops at the minor that was tested.

**What was run.** Each of the fifteen npm starters was copied to an empty directory, installed from the registry with `--ignore-scripts`, and tested with `npm test`, one at a time, on npm 10.9.4 (Node 22.22.1), npm 10.9.9 (Node 22.24.0) and npm 12.2.0 (Node 24.19.0). Every install and every suite passes (including the two `full-service` starters, which boot a real SQLite file), and on npm 10.9.4 the test counts are the ones they had under 4.0.18. `stone test --coverage` ran on a service starter and a React starter, and `npm audit` lists none of the three Vitest advisories.

Vite stays at 6.4.x, as before: Vitest 5 asks for `vite` as a peer, and the service and native starters pin `^6.4.6` while the React starters receive it through `@stone-js/use-react`. Vitest 5 declares `^22.12.0 || ^24.0.0 || >=26.0.0`: on Node 20.19.2 npm only warns about the engine range, and the one starter tried there passed.
