---
"@stone-js/use-view": patch
---

fix(use-view): head attributes without a value are left out, and `class` accumulates the same way on the client as on the server

Two follow-ups to the `<html>` / `<body>` attribute merge.

**An attribute whose value is `undefined` or `null` is omitted.** `htmlAttributes({ lang: undefined })` rendered `lang="undefined"` (and `null` rendered `lang="null"`), which also replaced the template's own `lang="en"` with the word `undefined`. The shared `serializeAttributes` wrote every value through `String()`, and the client side did the same for `<meta>`, `<link>` and `<script>`. Now such an attribute is not written, so the template's value stays and `{ lang: locale }` is safe when `locale` may be unknown. The declared type allows it (`Record<string, string | null | undefined>`). Strings, numbers and the empty string are written exactly as before, and the values of `<html>` / `<body>` attributes stay strings (a boolean is still written as `"true"` / `"false"`, which `aria-*` and `data-*` attributes need).

The server already skipped missing values and `false`, and wrote `true` as a bare attribute, on `<meta>`, `<link>` and `<script>`. The browser did not: for a `<link>` it wrote `"undefined"` for a missing value and `"false"` for `false` (an attribute that is present, so it meant the opposite) and `"true"` for `true`; for a `<script>` and a `<meta>` it wrote `"undefined"` for a missing value (booleans on a script were already right). It now follows the server: missing and `false` mean no attribute (and remove one a previous head set), `true` is a present, empty attribute. A link or script that is applied again unchanged is left untouched, booleans included.

**`class` merges across nested heads and on the live element.** `HeadManager` merged nested heads with an object spread, so a page's `class` replaced the layout's, and `applyHeadToDocument` called `setAttribute('class', ...)`, which replaced the whole attribute, template classes included: the server merged and the browser overwrote. Now:

- `HeadManager.merge()` and the `htmlAttributes()` / `bodyAttributes()` setters combine `class` tokens, outer head first, each token once. Every other attribute is won by the inner head, by name and case-insensitively, keeping its place. An inner attribute without a value does not wipe the outer one.
- `applyElementAttributes` / `applyHeadToDocument` add the head's tokens to the element's `class` instead of replacing it. A later call that names `class` takes back the tokens Stone.js added earlier (so a navigation does not pile classes up) and never removes a token the element already had. Nothing is written when nothing changes.

Behaviour to know: calling `bodyAttributes({ class: 'a' })` then `bodyAttributes({ class: 'b' })` on one head now gives `a b`, where the second call used to replace the first. A call to `applyElementAttributes` / `applyHeadToDocument` that does not name `class` leaves `class` alone, as before.

**The browser writes the same `<meta>` and `<script>` elements the server does.**

- `applyScript` put the `content` of an inline script in a `content` attribute, so the code never ran and the text stayed empty, while the server writes it as the script's text. It now sets the text with `textContent` (never `innerHTML`), before the element is inserted. A script with no `type`, or a JavaScript one, runs when inserted, exactly as on the server; `application/ld+json` and other data types stay inert. An inline script is identified by its attributes, so a changed `content` updates the same element and the same descriptor applied again changes nothing (it used to be added again on every apply). Scripts with a `src` are identified by their `src` as before.
- `applyMeta` only knew `name`, `property` and `content`: `charset`, `http-equiv`, `itemprop` and every other attribute were dropped, and a meta with only one of those was ignored. It now writes every field the server serializes, identifies elements the way `HeadManager` dedupes them (`name`, else `property`, else `http-equiv`; `charset` once per document, an existing one, the template's included, is kept; a lone `itemprop` by its whole shape), and a later head replaces the element it names, attributes it leaves out included. A meta no field identifies is still ignored. A `name` containing a quote no longer throws a selector error.
- Attribute names on head elements are sanitized as on the server, instead of throwing on an invalid name.
- A JSON-LD block is no longer added again on every apply: the same block applied twice is one element.
- **A page rendered on the server was written a second time by the client.** The server's head elements carry no marker, so the first client apply found none of them and appended a twin of every meta, link, style, script and JSON-LD block. Now that inline scripts run, that would also have run an inline script twice. The client takes over an element that is exactly what the descriptor describes (same attributes, same text) instead, and leaves any other element of the template alone.

**The other gaps between the browser's head and the server's.**

- `applyStyle` wrote only `type` and `media`; it now writes every attribute of the descriptor (`nonce`, `id`, `data-*`, ...) with the server's name sanitizing and value rules, and a style Stone.js already made with the same content is updated in place, attributes the new descriptor leaves out removed.
- `head.base` was ignored by the client. It is now written as the server writes it: one `<base>` per document, none without an `href`. A `<base>` of the template is left alone (as a `charset` is) unless it is exactly the head's, which Stone.js then takes over; the one Stone.js made is updated in place.
- `MetaDescriptor.content` was typed as required, yet a `charset` or `itemprop` meta has none and an `http-equiv` one is often built without a cast. `content` is now optional, and `charset`, `http-equiv` and `itemprop` are typed fields, so `metas: [{ charset: 'utf-8' }]` compiles. A reader of `meta.content` now sees `string | undefined`.
- `applyLink` built a CSS selector from `rel` and `href`, so a quote in either threw. It now walks the links, like `applyMeta` and `applyScript`.
- On `link` and `script` updates, attributes a later descriptor leaves out are removed, as `applyMeta` now does. Only elements Stone.js owns (marked by it, or taken over from the server because they matched exactly) are ever updated: the template's own elements are never touched.

Behaviour to know: two inline scripts of one shape (same attributes) that come from separate `applyHeadToDocument` calls, for instance two components each calling `useHead`, are one element, and the later content replaces the earlier text without running again. Give each an `id` to keep them apart. In one head, several scripts of one shape stay separate.
