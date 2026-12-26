---
"@stone-js/cli": patch
---

fix(cli): the build detects what a project declares, not which words its files contain

When `stone.config` and the command line say nothing, `stone build` reads the files under `app/` to decide how to build: declarative or imperative (`isDeclarative`), lazy views (`isLazyViews`) and client-side or server-side rendering (`isCSR`, `isSSR`, `inferRenderingStrategy`). Each of those was a text test, `content.includes('@StoneApp')` and the like, so a file that merely *mentioned* a name decided for the whole project. A documentation page whose JSX shows `@StoneApp()` in a code sample, a comment that cites `@Routing`, a string or a template literal that spells `import ... from '@stone-js/browser-adapter'`: every one of them carries the words and declares nothing, and each could flip the detection. The worst of them, because client-side rendering is tested first: one page that quoted a single browser adapter import made a server-rendered application build as a single page application.

The three checks now read the file's syntax tree, as `declaresAppLevelDecorator` already does for the lazy pages check:

- **Declarative**: a class carries `@StoneApp`, and the file imports `@stone-js/core`.
- **Lazy views**: the file imports `@stone-js/router` and either a class carries `@Routing` or `routerBlueprint` is used as code.
- **Rendering**: the strategy comes from the modules the file imports. The browser adapter alone is client-side, next to another adapter it is server-side. Imports count in every form: `import`, `export ... from`, `import x = require('x')`, `import('x')`, `require('x')` and the `import('x')` of a type.

The same words in a string, a template, a comment, a JSX attribute or JSX text are never a declaration. An imperative project (`defineStoneApp(...)`, `routerBlueprint`, `browserAdapterBlueprint`) is recognised as before.

What an existing project can notice, and only when its `app/` folder holds a file that mentions these names without declaring them (a documentation page, a sample): that file no longer makes the project declarative, no longer turns lazy views on (the default configuration already turns them on, so that check only decides when `lazy` is left unset), and no longer makes it read as client-side or server-side rendered. The documentation site is the example: before its restructuring it read as both client-side and server-side rendered because of its pages, and it is now only server-side rendered, which is what it is.

Checked against everything this repository holds: 2,034 `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs` and `.mjsx` files, among them 38 application folders (the starters, the lab applications, the blog starters, the monorepo apps, the testing fixture and the documentation site). The 37 application entry files of the starters, the lab, the blog starters and the site keep the verdicts they had, and 37 of the 38 projects get the same four answers (lazy views, declarative, client-side, server-side). The 95 files whose verdict moves are all files that mention the names without declaring them (documentation pages, the JSDoc of decorators, strings in tests), and an independent reading, the old text rules applied to the output of `maskNonCode`, agrees with the new one on all 2,034. Two small things also change for real code: `@ StoneApp()` with a space after the arobase is now recognised, and a decorator on a method or a field is no longer taken for the application's declaration.

A file that does not parse keeps the text test it was always judged by. Files are parsed only when they contain the words in question, and a parsed file is remembered until its text changes, so detection costs close to what the text test did, even on a documentation site whose pages all mention these names.

`inferRenderingStrategy(content, fileName?)` takes an optional second argument, the file name, so a `.ts`, `.tsx` or `.jsx` file is parsed as what it is (default: TSX). `readSourceDeclarations(source, fileName)` and the `SourceDeclarations` type are new exports: they list the modules a file imports, the decorators of its classes and the identifiers it uses.
