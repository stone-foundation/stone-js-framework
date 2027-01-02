# Stone.js website

The Stone.js website and documentation, built with Stone.js itself: `@stone-js/use-react`, the browser and Node HTTP adapters and `@stone-js/i18n`, pre-rendered by `stone build --ssg`. The site is the proof of what it documents.

The structure, the layers and the rules that `pnpm check` enforces are in [ARCHITECTURE.md](./ARCHITECTURE.md). Read it before adding a page.

## Run it

From the repository root, install and build the workspace packages once. The site and its checks run against the built `dist` of the framework:

```bash
pnpm install
pnpm run build:ci
```

Then, from `stone-js-website`:

```bash
pnpm dev          # syncs the version label, then `stone dev`: server rendering with hot reload
pnpm build        # syncs the version, `stone build --ssg`, takes the server bundle out, then the 404 page, the API reference, the feed and the Markdown twins
pnpm build:app    # the build alone, without pre-rendering and with its server bundle
pnpm preview      # `stone preview`: serves the server build of `pnpm build:app` (the folder of `pnpm build` is static and has no server)
pnpm verify:artifact   # fails when `dist/` holds a server module (`.mjs`) or a source map (`.map`): the deploy runs it
pnpm check        # typecheck, layers, copy, catalogs, content, snippets, prompts
pnpm test         # the tests of the generators (`scripts/*.test.mjs`)
```

`sync:version` writes `app/version.ts` from the latest `@stone-js/core` on npm (see the header of `scripts/sync-version.mjs`). Offline, it falls back to the workspace version and says so.

## What the build does

`stone.config.mjs` is almost empty on purpose. The rendering strategy is deduced from the adapters the application stacks (browser and Node HTTP, so server rendering), and `--ssg` in the `build` script turns it into a pre-rendering build. The pages with a fixed path are found by the build itself. The two page classes that serve many documents (`/docs/:section/:slug` and `/blog/:slug`) get their paths from `app/data/docs.json` and `app/data/blog.json`, so a page exists in one place only. A documentation page marked `soon` and a blog entry marked `draft` are not pre-rendered.

`stone build --ssg` starts the site's own server to pre-render the pages, and its bundle (`server.mjs`, `assets/server-*.mjs`) stays in the output. A static host serves every file it is given, so `pnpm build` runs `scripts/prune-server-bundle.mjs` right after it, and the deploy runs `scripts/verify-artifact.mjs` before the upload: nothing of the server, and no source map, is ever published.

`public/` is copied as it is to the build root: the `CNAME` of the custom domain, `.nojekyll`, `robots.txt` (everything may be read, and it points at `llms.txt`; a test reads the built file), the fonts, the icons, the social cards (`og/`) and the vendored DocSearch stylesheet.

## Content

- **Documentation and articles** are data, not markup: one JSON document per page and per language, in `content/docs/<locale>/<id>.json` and `content/blog/<locale>/<slug>.json`, made of typed blocks (`h2`, `p`, `list`, `code`, `codetabs`, `callout`, `props`, `table`, `seealso`...). The model is `app/contracts/content/docs.ts`. The site map of the documentation is `app/data/docs.json`, and its titles are in the `docs-nav` catalog.
- **Code listings** are in `content/<kind>/snippets/<id>.txt`, one file per page, shared by every language. Each listing opens with a mark: `=== c07 compile ===` (type-checked in CI against the built workspace packages) or `=== c08 skip: <reason> ===` (shown as it is, the reason says why it cannot be checked). `bash` and `json` listings need no mark. An unmarked JavaScript or TypeScript listing fails `pnpm check:snippets`.
  - `node scripts/check-snippets.mjs --only docs/frontend/pages` checks one document, or every document under a folder.
  - `--keep` keeps the temporary project and prints where it is, to run `tsc -p` on it by hand.
  - `--mark-passing` marks `compile` every unmarked listing that already type-checks.
- **The words of the interface** (navigation, landing, ecosystem, starters, metadata) are JSON catalogs in `app/**/i18n/<locale>/<namespace>.json`. There is no copy in the code: `pnpm check:copy` fails on a literal word in a component, a view, a page, a service, a hook or a data file.
- **Facts** (a module id, a route, a date, a version) are typed registries in `app/data` and are never translated. The words about them are keyed by the same id in a catalog. The ecosystem page is `app/data/ecosystem.ts` plus `app/views/ecosystem/i18n/en/ecosystem.json`.
- **Inline markup** in a string is a closed set: `<code>`, `<strong>`, `<em>`, `<kbd>`, `<br/>`, `<a href>` for an external address and `<link to>` for an internal one.
- No em dash and no en dash in copy. Use a period, a comma, a colon or a middot (·).

## Made for assistants too

An assistant repeats what it reads, so the site gives it something it can read and trust. All of it is generated from the content the pages are drawn from, never written by hand.

- **A Markdown twin** of every documentation page and every article, at the address of the page followed by `.md` (`/docs/start/install.md`, `/blog/agent-superpowers.md`). `scripts/build-markdown.mjs` writes them into `dist/` after the pre-rendering, from the same blocks as the page. A tab that shows both paradigms writes both, each under its own heading. Internal links are absolute and point at the twin. The head of the page announces its twin (`<link rel="alternate" type="text/markdown">`).
- **`llms.txt` and `llms-full.txt`**, from the same script. `llms.txt` is the documentation tree in sidebar order, titled by the `docs-nav` catalog and described by the `head.description` of each page, then the blog list. `llms-full.txt` is every documentation page in reading order, in one file, with the version label. The words around them (the summary, the headings) are in `llms/en.json`.
- **The assistant prompts** (`app/data/prompts.json`, read by `app/lib/prompts.ts`) are gated by the version they need. A prompt whose `since` is later than the version published on npm is hidden from the page and left out of the twins. `pnpm check:prompts` proves each prompt against the workspace. `scripts/replay-prompts.mjs` replays the commands of a prompt from the npm registry in an empty folder: it needs the network, so it is not part of `pnpm check`. Run it, and have it pass, before setting a `since` to a version that has just shipped.

## Search, analytics, API reference

- **Search** is [Algolia DocSearch](https://docsearch.algolia.com). `SearchConfig` publishes the application id, the search-only key and the index name under `app.search`, and `app/components/docs/DocSearch.tsx` loads the runtime in the browser. Algolia's crawler fills the index from the deployed site: update its configuration when the URL structure changes.
- **Analytics** is the Google tag. `AnalyticsService` loads it in the browser only and records the page views of the navigations inside the application. The measurement id is `app.analytics.ga` (`AnalyticsConfig`).
- **What the site says about stability** follows the release that is out. `app.stability` (`SiteConfig`) is `unfrozen` before 0.9.0, `frozen` from 0.9.0 to 1.0.0 and `stable` from 1.0.0, worked out by `app/lib/stability.ts` from the version `sync:version` reads on npm. A catalog gives a passage that depends on it as `{ "unfrozen": ..., "frozen": ..., "stable": ... }` (the FAQ answer about production, the roadmap pillar, the announcement bar) and a view picks with `choose()`. `scripts/stability.test.mjs` fails on a passage that lacks a state, and on a text that says more than its state allows; `scripts/site.test.mjs` builds the site at 0.8.20, 0.9.0 and 1.0.0 and reads the page.
- **API reference**: `scripts/build-api.mjs` runs one TypeDoc over every `@stone-js/*` library package that has a `src/` and a `typedoc.json` (50 at the time of writing, the script discovers them), writes the result into `dist/api` and the site serves it at `/api/`. It is never committed. Type checking is skipped during the generation, so cross-package resolution noise never blocks the build.
- **Feed**: `scripts/build-feed.mjs` writes `dist/blog/feed.xml`.

## Languages

English first. Adding a language is adding files and flipping `ready` in `LocaleConfig`: see "Adding a language" in [ARCHITECTURE.md](./ARCHITECTURE.md). Each page sets `<html lang>`, and a page that is not translated yet falls back to English.

## Deploy

GitHub Pages, from `.github/workflows/deploy-website.yml`. On a push to `main` that touches the site, the core manifest (the version label) or the workflow, the workflow builds the framework packages with `pnpm run build:ci`, runs `pnpm --filter @stone-js/website run check`, then `pnpm --filter @stone-js/website run build`, checks with `verify:artifact` that `dist` holds no server bundle and no source map, and publishes `stone-js-website/dist`. The custom domain is in `public/CNAME`, so the base path is `/`.

## Design

Identity « Obsidienne & Braise ». The entry stylesheet is `assets/css/index.css`, which imports `fonts.css` and `landing.css`. Both themes are at parity: `prefers-color-scheme`, with a `[data-theme]` override. Every animation respects `prefers-reduced-motion`. The Braise gradient is reserved for the keystone and the primary calls to action, Cuivre is ornament only.

The Continuum is told through quantum mechanics: the domain lives in superposition across contexts, and the run is the observation that collapses it. The copy follows the [manifesto](https://evens-stone.github.io/continuum-manifesto/manifesto).
