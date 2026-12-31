---
"@stone-js/use-react": patch
---

fix(use-react): the page a server-rendered build freezes into its server is data, not code

`stone build` of a server-rendered application writes its `index.html` into `.stone/tmp/template.mjs`, which the built server imports to render every page. The document was pasted between two backticks, so it was a JavaScript template literal and not a string:

- A backtick in the page (a code sample in a help text) or a backslash (a Windows path, a `\u` in prose) made `template.mjs` a syntax error. The build went through, and the server died at start with `SyntaxError: Unexpected identifier` or `Invalid Unicode escape sequence`.
- A `${...}` in the page was evaluated by the server, without a word, and the page was served with the result: `total: ${1 + 1}` came out as `total: 2`. The document was executed as code.

The document is now written as a string literal (`JSON.stringify`), so it comes out of the server exactly as it went in. A page with no backtick, no backslash and no `${` is unchanged byte for byte. A page that relied on `${...}` being evaluated in `index.html` gets the text as written: `index.html` is a document, and its placeholders are the HTML comments (`<!--app-html-->`, `<!--app-head-->`).
