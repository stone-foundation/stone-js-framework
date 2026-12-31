# Stone.js - Use View

[![npm license](https://img.shields.io/npm/l/@stone-js/use-view)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/use-view)](https://www.npmjs.com/package/@stone-js/use-view)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/use-view)](https://www.npmjs.com/package/@stone-js/use-view)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

The framework-agnostic view engine layer for Stone.js: page/head contracts, rendering modes, XSS-safe SSR snapshots, server data-fetching, and the `ViewEngine` interface shared by every view integration.

---

## Overview

**Stone.js Use View** is the shared foundation beneath every Stone.js view integration — [`@stone-js/use-react`](https://www.npmjs.com/package/@stone-js/use-react) today, `@stone-js/use-vue` and a React Native binding next. It contains **no React and no DOM code**: a concrete engine plugs in through the `ViewEngine` interface, while the universal rendering concerns (head/SEO, SSR/SSG/streaming, hydration snapshots, server data loading) live here, once, for all engines.

> Write your view logic once; the view engine applies it to any rendering mode.

## Why Stone.js Use View?

- **Engine-agnostic** — the same contracts describe a React element, a Vue vnode, or any node type.
- **Universal rendering** — one model for CSR, SSR, SSG and streaming SSR.
- **Secure by default** — SSR state snapshots are serialized XSS-safe; head attributes are escaped.
- **SEO-first** — a fluent head manager for title, Open Graph, Twitter cards, canonical, robots and JSON-LD.
- **No duplication** — engines implement a thin adapter; everything universal is shared.

## Key Features

- **Head/meta management** — `createHead()` / `defineHead()` fluent builder (title templates, OG, Twitter, JSON-LD, robots, canonical, hierarchical merge) and `serializeHead()` for SSR/SSG.
- **XSS-safe snapshots** — `serializeSnapshot()` / `renderSnapshotScript()` / `parseSnapshot()`.
- **Server data-fetching** — `defineServerLoader()` and a `ServerLoaderContext` (token/cookies aware) with graceful fallback to client rendering.
- **Rendering modes** — `RenderingMode` (`csr` | `ssr` | `ssg`) and a `ViewEngine` contract with `renderToString` and `renderToStream`.
- **Contracts** — `IView`, `ViewRenderContext`, `HeadContext`, `MetaView`, `Laziable`.

## Installation

```bash
npm install @stone-js/use-view
```

## Usage Example

```ts
import { createHead, serializeSnapshot } from '@stone-js/use-view'

const head = createHead()
  .title('Home')
  .titleTemplate('%s — Stone.js')
  .description('Universal rendering, done right.')
  .og({ type: 'website', image: 'https://stonejs.dev/og.png' })
  .jsonLd({ '@context': 'https://schema.org', '@type': 'WebSite', name: 'Stone.js' })
  .toContext()

const snapshot = serializeSnapshot({ user }) // XSS-safe, embed in <script type="application/json">
```

### `<html>` and `<body>` attributes

`htmlAttributes()` and `bodyAttributes()` write onto the document's own tags. They are **merged by name** with what the HTML template already carries, never appended, so a template that says `<html lang="en">` and a page that says `lang: 'fr'` give `<html lang="fr">`, not two `lang` attributes (a browser keeps the first one, which would be the template's).

```ts
const head = createHead()
  .htmlAttributes({ lang: 'fr', dir: 'ltr' })
  .bodyAttributes({ class: 'dark' })
  .toContext()

applyHeadToHtml(head, '<html lang="en" data-app="docs"><head><!--app-head--></head><body class="app"></body></html>')
// <html lang="fr" data-app="docs" dir="ltr"> ... <body class="app dark">
```

- An attribute the head names **replaces** the template's value for the same name (names are matched case-insensitively).
- `class` is the exception: its tokens are **combined**, the template's first, then the head's, each token once.
- An attribute whose value is `undefined` or `null` is **left out**, so the template's own value stays: `htmlAttributes({ lang: locale })` is safe when `locale` may be unknown. (An empty string is a value and is written.) This holds for every head element, not only `<html>` and `<body>`: a `meta`, `link` or `script` field that is `undefined` or `null` is omitted, `false` omits it too, and `true` writes a boolean attribute (`<script async>`). The values of `<html>` and `<body>` attributes stay strings: a number or a boolean is written as its string (`aria-hidden="true"`).
- Attributes only the template has are kept as written; attributes only the head has are added at the end of the tag.
- The template's quoting (`"…"`, `'…'`, or none) and spacing are left alone for every attribute the head does not touch.
- Names are sanitized and values escaped, so a head built from untrusted data cannot break out of the tag.

#### Nested heads

A layout and a page each build a head, and `merge()` puts them together (the page is the inner head). The rules above hold between heads too: the inner value wins by name (case-insensitively), `class` tokens accumulate, outer first, each token once, and an inner attribute without a value does not wipe the outer one.

```ts
const layout = createHead().bodyAttributes({ class: 'site wide' }).htmlAttributes({ lang: 'en' })
const page = createHead().bodyAttributes({ class: 'wide post' }).htmlAttributes({ lang: 'fr' })

const merged = layout.merge(page).toContext()

merged.bodyAttributes // { class: 'site wide post' }
merged.htmlAttributes // { lang: 'fr' }
```

Calling `bodyAttributes()` twice on one head merges the two maps the same way (`class` accumulates; any other name takes the later value).

#### In the browser

`applyHeadToDocument` (and `applyElementAttributes`) gives the live element the same result the server wrote, so a page that is hydrated or navigated to ends up with the same tags:

- `class` **adds** its tokens to the element's, it does not replace the attribute: the template's own classes survive.
- A later call that names `class` takes back the tokens the earlier one added and adds its own. Navigating from a page with `class: 'dark wide'` to one with `class: 'light'` leaves `light` and whatever the template had, not `dark wide light`. A token the element already had before Stone.js touched it is never removed.
- A page that comes from the server already has its head merged into the markup, so on the first call a token the head names counts as the page's own.
- A call that does not name `class` leaves the element's `class` alone, tokens added earlier included. Pass `class: ''` to clear the page's tokens without adding any.
- Any other attribute is set with the head's value (innermost wins), unless its value is `undefined` or `null`, in which case the element keeps its own.

### Head elements in the browser

`applyHeadToDocument` writes the same head the server does, element for element:

- **Meta.** Every field of a meta descriptor becomes an attribute (`name`, `property`, `charset`, `http-equiv`, `itemprop`, `content`, and any other), with the same name sanitizing and value rules as the server. A later head replaces the element it names, attributes it leaves out included. Elements are identified like `HeadManager` dedupes them: by `name`, else `property`, else `http-equiv`; a `charset` is one per document, so when the document already has one (the template's, say) it is kept and none is added; a meta that has only an `itemprop` is identified by its whole shape, so two of them with different content are two elements. A meta that nothing identifies is ignored.
- **Scripts.** The `content` of a script descriptor is the **text** of the `<script>` (set with `textContent`, never parsed as markup), as the server writes it. A script with a `src` is identified by its `src`; an inline one by its attributes, so a changed `content` updates the same element, and the same descriptor applied again changes nothing. Several inline scripts of one shape in a head are matched in order from one head to the next; give each its own `id` to keep them apart whatever the order.
- **Scripts of separate calls.** An inline script is identified by its attributes, so two scripts of one shape that come from separate calls (two components each calling `useHead`) are one element and the later content replaces the earlier text, without running again. Give each its own `id` to keep them apart.
- **Inline code runs.** A script with no `type`, or with a JavaScript one, is **executed by the browser when it is inserted**: it is the code you wrote in your own head, as on the server. A data type such as `application/ld+json` stays inert, and a script already in the document is not run again when its text changes. Put only trusted code in `content`.
- **Links, scripts, styles.** The element Stone.js made for a descriptor is updated in place: its `rel` + `href` (link), `src` (script with a `src`) or content (style) identify it, every attribute the descriptor names is written (a style gets `nonce`, `id` and any other, as the server writes them) and every attribute a later descriptor leaves out is removed. An element of the template is never updated or given to Stone.js, even one with the same `rel` and `href`.
- **Base.** `base` is written as the server writes it, one `<base>` per document and none without an `href`. A `<base>` the template already has is left alone (like a `charset`), unless it is exactly the one the head describes, which Stone.js then takes over; the one Stone.js made is updated in place, a `target` left out removed.
- **JSON-LD.** A block (`jsonLd`) is added once: the same block applied again does not pile up.
- **A page rendered on the server** arrives with its head already in the markup. The first `applyHeadToDocument` on it takes over each element that is exactly what the descriptor describes (same attributes, same text) instead of writing a twin, so nothing is duplicated and no inline script runs a second time. An element of the template that differs in any attribute or in its text is left as it is.

## Learn More

This package is part of the Stone.js ecosystem, a modern JavaScript framework built around the Continuum Architecture.

Explore the full documentation: [https://stonejs.dev](https://stonejs.dev)

## API documentation

- [API](https://stonejs.dev/api)

## Contributing

See [Contributing Guide](https://github.com/stone-foundation/stone-js-framework/blob/main/CONTRIBUTING.md).
