# The website's architecture

stonejs.dev is a Stone.js application: the framework documenting itself. Anyone who wants to know what a well-structured
Stone.js project looks like can read this one. Each folder is one concept of the framework, and the rules below are checked
by scripts, not by goodwill.

```
stone.config.mjs      the build: rendering, SSG. Zero-config except where the site is special
index.html            the shell every page is rendered into (no fixed language: each page sets <html lang dir>)
content/              long-form content, one file per page and per language (docs, blog), loaded on demand
llms/                 the words of the generated machine-readable files (llms.txt, llms-full.txt, the Markdown twins)
app/
  Application.ts      the manifest: adapters and modules, as decorators. Nothing else
  config/             one @Configuration class per concern, published on the Blueprint under app.*
  services/           the domain: @Service classes (docs tree, blog, ecosystem, SEO, content loading)
  data/               facts as typed registries (ids, routes, dates, versions). Never words
  hooks/              site hooks: useT (translations), useReveal (scroll motion), useParadigm, useCurrentPath, useStarterCopy
  lib/                helpers that need no React and no container (syntax highlighting, snippet files, slugs, scrolling, the translator bound to an event)
  contracts/          the shared shapes, types only: config/, content/, data/, services/, ui/
  components/         PURE, reusable pieces: props in, markup out
  views/              compose components, read translations: what a page shows
  pages/              @Page classes: a route, its loader, its head, one view
  layouts/            @PageLayout classes: the frames pages sit in
  i18n/<locale>/      catalogs shared across the app (seo, common)
assets/css/           styles
scripts/              build helpers (the Markdown twins, the feed, the API reference) and the checks below
```

## Contracts

A **contract** is a shape that more than one module agrees on: what a `@Configuration` publishes (`app.site`), what an authored
document is (the docs block model, an article), what a service answers (`DocArticle`), what a registry holds (`Starter`),
what a view reads (the `Paradigm` a reader chose). Contracts live in one place, `app/contracts/<area>`, and hold types only (plus the
vocabulary constant of a model, such as the list of block types). Modules import them from there and stay focused on what
they offer: a config class sets values, a service answers, a view draws. Nobody imports a type from a module that happens to
define it, so a shape has one source of truth and moving an implementation never moves a contract.

What is not a contract stays beside its owner: a component's `Props`, a hook's return shape, one data table's row type. Those
are the module's own signature, and a pure component that had to reach into `app/contracts` for its props could no longer be
lifted out and reused as one file. The test is "does a second module depend on this shape?".

## The three layers

**Components** (`app/components`) are pure. They take everything through props and children and return markup.
They do not read translations, the container, the router or the Blueprint, and they contain no words of their own: a label
arrives as a prop. Local interface state (an open accordion, the active tab) is fine, it is not a dependency. Because they
are pure they can be reused by any view, and tested or shown in isolation.

**Views** (`app/views/<feature>`) assemble components into something a page shows. A view is where words come in
(`useT('landing-hero')`, the container's `i18n` service asked for its namespaces), where the Blueprint is read (`useConfig()`), where a service is reached (`useService('docs')`).
A view never declares a route and never loads data: it receives what it needs as props. Its catalogs sit next to it,
in `app/views/<feature>/i18n/<locale>/<namespace>.json`, one file per view, so a view and its words move together.
What two features both need lives in `app/views/common` (inline markup, the block renderer the docs and the blog share, the module
catalogue), with its own catalog. A feature view imports no other feature's view, with one exception: the `chrome` frame
(announcement, header, footer) that the docs shell and the landing wrap themselves in.

**Pages** (`app/pages`) are thin. A `@Page` class does three things: `handle` loads what the view needs through a
service, `head` describes the document through `SeoService`, and `render` returns one view. A page holds no markup of its own.
To translate, a page or a service declares `{ i18n }` in its constructor: the container's `i18n` is already in the visitor's
language when `handle`, `head` and `render` run (the i18n middleware moved it there), so `this.i18n.forNamespace('blog')`
needs no event passed down. A service never takes an event just to find a locale.

```tsx
@Page('/ecosystem', { layout: 'site' })
export class EcosystemPage implements IPage<ReactIncomingEvent> {
  constructor ({ ecosystem, seo }: { ecosystem: EcosystemService, seo: SeoService }) { ... }
  handle (): EcosystemTier[] { return this.ecosystem.tiers() }
  head ({ event }: PageHeadContext): HeadContext { ... this.seo.head(event, { title, description }) }
  render ({ data }: PageRenderContext<EcosystemTier[]>): JSX.Element { return <EcosystemView tiers={data ?? []} /> }
}
```

Dependencies only point down: `pages -> views -> components`, and `layouts -> views`. Services, config and data are
reached through the container or imported as plain modules, and never import a view.

## Words are not in the code

Every word a visitor reads lives in a catalog, so that a language is added by adding files, not by editing components.

- **Interface and marketing copy** (navigation, landing, ecosystem, starters, blog index, metadata): JSON catalogs under
  `app/**/i18n/<locale>/<namespace>.json`, discovered by `@stone-js/i18n` at any depth and loaded, lazily, for the visitor's
  language before the page renders. The file name is the namespace. Keys are camelCase and grouped by block
  (`hero.title`), a list is an array or an object keyed `0`, `1`, ... and read with `t.items('key')`.
- **Long-form content** (documentation, articles): `content/<kind>/<locale>/<id>.json`, one document per page and per
  language. A document is **data, not markup**: a title block and a list of typed blocks (`h2`, `p`, `list`, `code`,
  `callout`, `props`, `table`...; the model is `app/contracts/content/docs.ts`). The words, with their inline markup, are in the blocks;
  one generic view (`views/common/BlocksView`, shared by the docs and the blog) draws each block with a pure component. A page is therefore translated by writing
  another file with the same blocks in the same order, and `check-content` fails when a translation drifts. They are not
  catalogs of the interface: a visitor reading one page must not download them all, so the page loads its entry in
  `handle()` through `ContentService`, and the loaded article travels in the page data, so the browser hydrates with the
  words already in hand.
- **Inline markup** in a string is a small closed set: `<code>`, `<strong>`, `<em>`, `<kbd>`, `<br/>`, `<a href>` (external),
  `<link to>` (internal, routed by Stone.js). Render it with `<Tx ns k />` or `RichText`.
- **Code listings are content, not code**, and they are not words to translate. Interface listings live in `.txt` files
  imported with `?raw`; the listings of a content page live in `content/<kind>/snippets/<id>.txt`, shared by every
  language, one file per page, each listing opened by a `=== name ===` line (`app/lib/snippets.ts`). Both keep code out of
  every tool that reads source text (the lazy-page generator, the browser import stripper) and out of JSON escaping.
- **Facts are data**: a module's id, a route, a date, a version live in `app/data` and are never translated. The words
  about them are keyed by the same id in a catalog.

`pnpm check` enforces it: `check:copy` fails on any literal word in `components`, `views`, `pages`, `layouts`, `services`,
`hooks` or `data` (a literal that is not a word to translate takes a `copy-ok` comment), `check:catalogs` fails on a key
read but missing, and, once a second language exists, on a language that drifts from English, and `check:content` fails on a
malformed document, a broken internal link, a missing listing, a duplicate anchor, or a page of the site map without an article.

## Configuration

Site-wide values are published on the Blueprint by `@Configuration` classes in `app/config`, one per concern: `SiteConfig`
(`app.site`, `app.version`), `AnalyticsConfig`, `SearchConfig`, `LocaleConfig` (`stone.i18n.*` and `app.locales`). A
view reads them with `useConfig()`, a service or a page receives `blueprint` from the container. Nothing imports a
configuration object by path.

`stone.i18n.*` keys are set one at a time: setting the whole `stone.i18n` bucket would drop the catalogs the build injected.

## Adding a language

1. Add `<locale>` to `LocaleConfig` (`stone.i18n.locales` and `app.locales`).
2. Add the catalogs: for each `app/**/i18n/en/<ns>.json`, a `fr/<ns>.json` next to it; for each `content/<kind>/en/<id>.json`,
   a `content/<kind>/fr/<id>.json`. `pnpm check:catalogs` lists what is missing. A page not yet translated falls back to English.
3. Flip `ready` in `app.locales` when the language is complete.

## Adding a page

A route that is one page: a `@Page` class in `app/pages`, one view in `app/views/<feature>`, one catalog next to the view.
A collection (a documentation page, an article): one entry in the collection's data file, one content file per language
under `content/`, and the collection's single page class loads it by id. For a documentation page that is a line in
`app/data/docs.json` (id and path, the same file `stone.config.mjs` reads to know which pages to pre-render), its title in
the `docs-nav` catalog, and `content/docs/en/<id>.json` with its listings in `content/docs/snippets/<id>.txt` (each JavaScript or TypeScript listing opened by `=== name compile ===` or `=== name skip: reason ===`). No component,
view or page class is touched.

## Prompts for an AI assistant

A visitor who wants to start with an assistant copies a short prompt. A prompt is text a tool will act on, so the site answers for
it like it answers for code, and one script proves it (`pnpm check:prompts`).

- **Facts** are in `app/data/prompts.json`: the `id`, `since` (the first published version that provides every command the prompt
  relies on), `uses` (the commands and packages it names) and `placements`. **Words** are in the `prompts` catalog
  (`app/views/common/i18n/<locale>/prompts.json`, `items.<id>`): `lines`, or `declarative` and `imperative` when the commands differ
  by style, in which case the persisted paradigm switch reveals one and the copy button copies the one shown. One array item is
  one line, a command is written between backticks, `{{llms}}`, `{{page}}`, `{{package}}` and `{{module}}` are filled from the
  site settings and the registry.
- **Placements**: `landing:finale` (the second door of the finale), `docs:<page id>` (the page's content carries a
  `{ "type": "prompt", "slot": "docs:<page id>" }` block, where the author wants it) and `docs:modules` (one prompt for every
  module page of the registry tiers named in `moduleTiers`: `DocsService` places it, so a new module gets it with no edit).
  No prompt on a conceptual page.
- **Honesty is mechanical**: a prompt renders only when `since` is not later than `app/version.ts` (the latest `@stone-js/core` on
  npm). Among the prompts of a slot that are allowed, the newest `since` shows, so a prompt that needs a later release makes way
  for the earlier one and replaces it when that release is out. Nothing is flipped by hand.
- **`pnpm check:prompts`** fails on: a prompt without words (or words without a prompt), more than 8 lines, a dash, `curl`, `sudo`,
  `rm -rf`, `eval`, a pipe into a shell, a URL that is not this site, the project's GitHub or npm; a prompt that does not say
  to read `llms.txt`, to start from a starter or the existing project, to verify with the tests and to report what it ran; a command
  outside `npm create @stone-js`, `npm install -D @stone-js/<package>`, `npm test` and `stone <command>`; a command, a flag, a starter
  id or a package that does not exist in the workspace (the `stone` commands are read off the CLI sources); `uses` that differs
  from what the text uses. A prompt whose `since` the workspace has already reached must have everything it relies on; one that
  waits for a later release is only listed as pending. It also runs `app/lib/prompts.ts` against fixtures.
- **`node scripts/replay-prompts.mjs`** is the release gate the static check cannot be: it runs the commands of a prompt from the
  npm registry in an empty folder, then `npm test`. Run it, and have it pass, before a `since` is set to a version that has just
  shipped.

## Verifying

- `pnpm check`: types, layers respected (`check:layers`), no copy in code, catalogs consistent, content well formed, prompts proven (`check:prompts`).
- `pnpm build`: the SSG build. The prerendered pages are the product.

## Made for assistants

Each docs page and each article has a **Markdown twin** at its address followed by `.md`, and the site has an `llms.txt` and an
`llms-full.txt`. They are written at build by `scripts/build-markdown.mjs` from the same blocks and catalogs the pages are drawn
from (a page and its twin cannot say different things), with the words of the generated files in `llms/<locale>.json`. The
twin of a page is `twinOf(path)` in `app/lib/twin.ts`, and `PageSeo.twin` is how a page's head points at it.

The code of the docs is held to the same standard as the framework: every JavaScript or TypeScript listing is marked `compile`
(type-checked against the built packages by `check:snippets`) or `skip: <reason>`, and a listing with no mark fails the check.
A new page's listings are checked the day they are written.

## Verifying

- `pnpm check`: types, layers respected (`check:layers`), no copy in code, catalogs consistent, content well formed, every code
  sample compiled or marked with the reason it is not (`check:snippets`, which needs the packages built).
- `pnpm test`: the Markdown twins and `llms.txt` read back (every page has its twin, the links land, both paradigms are there).
- `pnpm build`: the SSG build, then the twins and the `llms` files. The prerendered pages are the product.
