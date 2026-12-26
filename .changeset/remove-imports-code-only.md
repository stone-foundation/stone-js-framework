---
"@stone-js/use-react": patch
"@stone-js/cli": patch
---

fix(use-react): excluded-module removal only rewrites code, never the text that mentions it

`removeImportsVitePlugin` removes the imports of the modules listed in `browser.excludedModules` and rewrites every use of what they imported (`Http.get()` becomes `{}`, `new Http()` becomes `{}`, a bare `Http` becomes `{}`). It did so with regular expressions over the raw source, so it also rewrote text that only *names* a removed identifier: a string (`'see Http.get() for details'` turned into `'see {} for details'`), the text of a template literal, a comment, a regular expression, JSX text. A documentation page that shows code samples came out with its samples gutted, and a sample that included an `import ... from` line had that line deleted and every identifier it declared rewritten across the whole file.

The plugin now asks the parser what is code. Strings, the text of template literals (not the `${ ... }` expressions inside them, which are code and are still rewritten), regular expression bodies, comments and JSX text, attribute strings included, are set aside before the rewrite and put back, byte for byte, after it. Module specifiers stay readable to the rewrite, so the import and the dynamic `import('module')` are removed as before.

For code, the output is the one it always was. Over 920 real source files of this repository, each treating every `@stone-js/*`, `react`, `vite` and `node:` import as excluded, the output is identical to the previous implementation's once the text of strings, templates, comments and JSX is made neutral. One thing does change for code: a call whose string argument holds a `)` (`Http.get('/a)b')`) used to be cut at that parenthesis and left a stray `b')`. It is now replaced whole.

A file that does not parse is left as it is and a warning names it, rather than rewritten from a guess about what is code. A file that imports none of the excluded modules is not parsed at all.

`@stone-js/cli` gains `maskNonCode(source, fileName)`, which returns the source with everything that is not code replaced by placeholders, and a `restore` function that puts the text back. It is what the plugin uses, and a build plugin that rewrites source text can use it the same way. It reads the file with the `typescript` parser the CLI already depends on, so no dependency is added.
