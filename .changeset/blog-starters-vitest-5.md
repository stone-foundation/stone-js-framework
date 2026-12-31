---
"@stone-js/blog-starters": patch
---

fix(blog-starters): Vitest 5 replaces the 4.0.x hold in the blog starters too, as in the main starters

The eight blog starters still declared `vitest` and `@vitest/coverage-v8` at `~4.0.18`, the range the main starters left for `~5.1.2` because it carries three Vitest advisories (GHSA-5xrq-8626-4rwp, GHSA-82fw-gwwq-j7x9, GHSA-qxg6-89mg-rqv8) and `npm audit` in a project scaffolded from it was red from the first install. They now declare `~5.1.2`, with the same tilde and for the same reason: npm 10 only resolves 5.1.2 among the 5.x releases tried.

Each blog starter was copied to an empty directory, installed from the registry with `--ignore-scripts` on npm 10.9.4 (Node 22.22.1) and tested with `npm test`, once with `~4.0.18` and once with `~5.1.2`. Every install and every suite passes in both, with the same test counts.
