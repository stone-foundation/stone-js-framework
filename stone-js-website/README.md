# Stone.js website

The Stone.js website and documentation, built with Stone.js itself (use-react, SSG). Dogfooding is the point: the site is the proof.

## Run it

```bash
npm run dev       # dev server (SSR) with HMR
npm run build     # SSG build (pre-renders the routes listed in stone.config.mjs)
npm run preview   # serve the production build
```

## Design system (light, reusable)

Identity: « Obsidienne & Braise ». Single source of truth for values: the brand charter (tokens v1.0).

- `assets/css/index.css` is layered and is the only stylesheet:
  1. **tokens**: colors, fonts, motion (`--bg`, `--braise`, `--ease`, ...). Both themes at parity: `prefers-color-scheme` + `[data-theme]` override.
  2. **base**: reset, typography defaults.
  3. **primitives**: `.wrap`, `.eyebrow`, `.btn`, `.icon-btn`, `.sec-head`, `.reveal`, `.code` (+ syntax classes `.kw/.fn/.st/.cm`). Reuse these before writing new CSS.
  4. **sections**: one block per landing section, prefixed by its component.
- `app/components/ui/`: behavioral primitives (`Reveal` for scroll reveals).
- `app/components/brand/`: the brand (`Portal`, the emblem; unique gradient `id` per instance).
- `app/components/`: chrome (`Header`, `Footer`).
- `app/sections/`: one file per landing section. A section owns its copy and its data.
- `app/pages/`: routed pages (`@Page`). Pages compose sections; they hold no styling.

Rules:
- No em-dashes in copy. Use a period, comma, colon or a middot (·).
- The Braise gradient is reserved for the keystone and primary CTAs. Cuivre is ornament only.
- Every animation must respect `prefers-reduced-motion` (see section 13 of the CSS).
- New pages: add the route to `stone.config.mjs` (`ssg.routes`).

## Docs system (light design, built to grow)

The documentation is a dogfooded set of Stone.js pages under a shared layout.

- `app/docs/nav.ts` is the **single source of truth** for the whole course: sections and
  pages. It drives the sidebar and the prev/next pager. Pages not written yet are marked
  `soon` (shown greyed, excluded from routing and the pager), so the course shape is always
  visible without dead links. `DOC_ROUTES` lists the built pages; mirror it in
  `stone.config.mjs` (`ssg.routes`) when a page ships.
- `app/docs/DocLayout.tsx` is the `@PageLayout({ name: 'docs' })`: header, sidebar,
  article outlet, TOC, footer, mobile drawer. Pages opt in with `@Page(path, { layout: 'docs' })`.
- `app/docs/components/`: `Sidebar`, `Toc` (reads rendered headings, scroll-spy),
  `ParadigmSwitch`, and content primitives:
  - `content.tsx`: `ArticleTop`, `Lead`, `H2`/`H3` (auto-anchored for the TOC), `Callout`
    (`note` / `important` / `future`), `Principle`, `Aphorism`, `Pager`.
  - `Code.tsx` + `highlight.ts`: `Code` (single block) and `CodeTabs` (paradigm-aware),
    syntax-highlighted with Prism. Highlighting is isomorphic and deterministic, so the SSG
    output already ships coloured and hydration matches. Token colors come from `--hl-*`
    design tokens (bespoke « Obsidienne & Braise » theme, follows light/dark).
- `app/docs/pages/`: one file per page. A page returns `ArticleTop` + content + `Pager`.

Two conventions carry the pedagogy (see the strategy plan §0):
- **Taught twice**: every Foundations concept uses `<Principle principle={…} incarnation={…} />`
  (the agnostic truth, then the Stone.js incarnation).
- **The global paradigm switch**: `<CodeTabs decl imp />` renders BOTH variants; a
  `data-paradigm` attribute on `<html>` reveals exactly one via CSS. No hydration mismatch,
  declarative shows even without JS, and the choice persists (restored before paint by the
  no-flash script in the layout). Theme works the same way.

To add a page: create it under `app/docs/pages/`, flip its `soon` off in `nav.ts`, add its
path to `stone.config.mjs`. Nothing else to wire (pages are auto-discovered by decorator).

`public/` is copied verbatim to the build root. It holds `CNAME` (the custom domain), `.nojekyll` (so GitHub Pages
serves `/pagefind/*` and any underscore paths), the fonts and the social cards. It holds no `llms.txt`: that file is generated
(see the next section).

## Made for assistants too: Markdown twins, `llms.txt`, checked samples

An AI assistant repeats what it reads, so the site gives it something it can read and something it can trust. All of it is
generated from the content the pages are drawn from, never written by hand.

- **A Markdown twin of every docs page and every article**, at the page's address followed by `.md` (`/docs/start/install.md`,
  `/blog/agent-superpowers.md`). `scripts/build-markdown.mjs` writes them into `dist/` after the SSG build, from the same blocks
  as the page: headings, text, lists, tables, callouts as blockquotes, code fenced with its language and file, and a tab that
  shows both paradigms writes both, each under its own heading ("Decorators", "define*"). Internal links are absolute and point
  at the twin. The head of the page says so (`<link rel="alternate" type="text/markdown">`, through `SeoService`), and a docs page
  shows a small "Markdown" link.
- **`llms.txt` and `llms-full.txt`**, generated by the same script. Decision: `llms.txt` is generated, not hand-written and
  not merely checked, because a list of pages that is written by hand lags the day a page is added. It is the docs tree
  (`app/data/docs.json`) in sidebar order, titled by the `docs-nav` catalog and described by each page's `head.description`,
  then the blog list. The words around it (the summary, the headings, the links to the manifesto) are in `llms/en.json`, which
  `check-content` validates. `llms-full.txt` is the site name, the latest published version (`app/version.ts`, synced from npm)
  and every docs page in sidebar order, each introduced by its title and its URL. A prompt that is not live yet (see
  `app/lib/prompts.ts`) is left out of the twins, as it is left out of the page.
- **Code samples that compile.** Every JavaScript or TypeScript listing of the docs and the blog carries a mark on the line that
  opens it in `content/<kind>/snippets/<id>.txt`: `=== c07 compile ===` (type-checked, in CI, against the built workspace
  packages) or `=== c08 skip: <reason> ===` (shown as is; the reason says why it cannot be checked: a fragment, pseudo code, a
  config excerpt, a package the workspace does not install, or `framework: ...` for a docs sample the package does not support
  yet). An unmarked listing fails `pnpm check:snippets`. `node scripts/check-snippets.mjs --mark-passing` marks the new
  listings that already compile; `--only docs/routing/ --assume compile` shows what a page's listings get wrong. Build the
  packages first (`pnpm run build:ci` at the root): the check links them into a temporary project.

`pnpm test` runs the tests of the generator (`scripts/markdown.test.mjs`); `pnpm check` includes the snippet check.

## Search

Search is [Algolia DocSearch](https://docsearch.algolia.com). Keys live in `app/site.ts`
(the API key is the public search-only key). `app/docs/components/Search.tsx` loads the
DocSearch runtime on the client (dynamic import) and injects its button + Cmd/Ctrl+K modal;
navigation is routed through the SPA. The stylesheet is vendored to `public/vendor/docsearch.css`
and linked at runtime (the SSR build has no CSS loader, so it must not be imported from JS).
The index is populated by Algolia's crawler against the deployed site; update the crawler config
if the URL structure changes.

## Analytics

Google Analytics (gtag) via `app/components/Analytics.tsx`, loaded once on the client and
rendered in both shells (landing + docs). Single-page navigations fire `page_view` from the docs
layout. The measurement id is in `app/site.ts`.

## Code blocks

`Code` / `CodeTabs` (see `app/docs/components/Code.tsx`) are Prism-highlighted and carry a
copy-to-clipboard button that confirms briefly on copy. `CodeTabs` copies whichever paradigm
variant is currently shown. In-page heading anchors and the TOC scroll smoothly via a shared
`scrollToId` helper (bypassing router interception of hash links).

## API reference (TypeDoc)

`scripts/build-api.mjs` generates one consolidated TypeDoc site for every @stone-js library
package (28 of them) into `dist/api`, so it ships with the SSG output and is never committed.
It is part of `npm run build` (after Pagefind) and served at `/api/`, linked from the
`Reference / API` page. The look comes from `assets/typedoc-theme.css` (the « Obsidienne &
Braise » palette mapped onto TypeDoc's variables, light and dark). Type-checking is skipped
during generation (`skipErrorChecking`) so cross-package resolution noise never blocks the docs;
declarations are still fully documented. Add or remove a package and the script picks it up
automatically (it discovers `stone-js-*` dirs with `src/` and a `typedoc.json`, minus a denylist).

## i18n

English first. `app/i18n.ts` is the seam a second language plugs into: it declares the locales
and the URL scheme (default locale at the root, others prefixed `/fr/...`) with `localizedPath`
/ `stripLocale`. Content and locale-prefixed route registration are a dedicated later pass; the
document already ships `<html lang="en">`.

## Deploy

GitHub Pages via `.github/workflows/deploy-website.yml`: Turbo builds the workspace deps then
the website (SSG + Pagefind), and the `dist/` is published. Served on a custom domain, so the
base path is `/` (no URL rewriting). Change the domain in `public/CNAME`.

## Storytelling

The Continuum, told through quantum mechanics: the domain lives in superposition across
contexts; runtime is the observation that collapses it. Copy follows the manifesto:
https://evens-stone.github.io/continuum-manifesto/manifesto
