# Stone.js - CLI

[![npm license](https://img.shields.io/npm/l/@stone-js/cli)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/@stone-js/cli)](https://www.npmjs.com/package/@stone-js/cli)
[![npm downloads](https://img.shields.io/npm/dm/@stone-js/cli)](https://www.npmjs.com/package/@stone-js/cli)
![Maintenance](https://img.shields.io/maintenance/yes/2026)
[![CI](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/ci.yml)
[![Release](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml/badge.svg)](https://github.com/stone-foundation/stone-js-framework/actions/workflows/release.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=stone-foundation_stone-js-framework&metric=coverage)](https://sonarcloud.io/summary/new_code?id=stone-foundation_stone-js-framework)
[![Security Policy](https://img.shields.io/badge/Security-Policy-blue.svg)](https://github.com/stone-foundation/stone-js-framework/blob/main/SECURITY.md)
[![CodeQL](https://github.com/stone-foundation/stone-js-framework/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/stone-foundation/stone-js-framework/security/code-scanning)
[![Dependabot Status](https://img.shields.io/badge/Dependabot-enabled-brightgreen.svg)](https://github.com/stone-foundation/stone-js-framework/network/updates)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-yellow.svg)](https://conventionalcommits.org)

The official CLI tool for building, running, and managing Stone.js applications.

---

## Overview

**Stone CLI** is the primary interface for creating and managing Stone.js projects.  
It provides a powerful set of built-in commands to bootstrap apps, serve them locally, build for production, and more.

Whether you're developing a backend microservice, a frontend SPA, a fullstack SSR app, or a CLI tool powered by Stone.js, the CLI helps you get started quickly and stay productive.

## Key Features

- Create and scaffold new Stone.js apps interactively
- Run development servers with hot reload
- Build production bundles and preview them
- Export third-party toolchain configs (e.g., Rollup, Vite)
- Type checking and cache clearing
- Discover and run custom commands defined in your app or installed libraries
- Let any package participate in the build with an agnostic plugin system
- Let any package own a build target outright, so a module decides how its applications are built

## Scaffolding: `stone init`

`stone init my-app` scaffolds a project from a starter. `--starter <id>` picks one starter and skips
the question; `--from <link,link>` (short form `-s`) names the packages that declare starters
(npm, git or a local path) instead of the official `@stone-js/starters` pack:

```bash
stone init my-app --from @stone-js/blog-starters --starter realtime-chat
```

## Plugins: participate in the build

The CLI is itself a Stone.js app, and it lets any package take part in the build and bundle
through an agnostic `StoneCliPlugin` contract. A plugin can run config-phase middleware, generate
code into `.stone/` and contribute modules or configuration to the built app, all without knowing
anything about the CLI internals.

```ts
// @acme/stone-acme/cli
export function acmeCliPlugin (options = {}) {
  return {
    name: '@acme/stone-acme',
    onPrepare (ctx) {
      ctx.writeFile('plugins/acme.mjs', "export const acme = defineConfig({ stone: { acme: {} } })")
      ctx.addModule('./plugins/acme.mjs') // its exports join the app modules
    }
  }
}
```

Load a plugin explicitly from `stone.config` (open to any package):

```ts
import { defineBuilderConfig } from '@stone-js/cli'
import { acmeCliPlugin } from '@acme/stone-acme/cli'

export default defineBuilderConfig({ plugins: [acmeCliPlugin()] })
```

First-party `@stone-js/*` packages that advertise a `stone.cliPlugin` contract in their
`package.json` are auto-discovered from your direct dependencies, so they stay truly zero-config.
Third-party plugins always go through `stone.config`, and every auto-discovered plugin is announced
on each build. Opt out with `autoDiscoverPlugins: false`.

A hook learns which command is running from `ctx.command`, always under the name the command is
registered with: `serve` for `stone dev`, `build` for `stone prod`, `preview` for `stone p`. Compare
against that one spelling, never against an alias. A word that matches no registered command (a
script of your project) is passed through as typed.

Full guide: [Participate in the build](https://stonejs.dev/docs/extending/cli-plugins).

### Rewriting source text safely

A plugin that rewrites source with patterns (to drop a server-only import from a browser bundle, say)
must not touch text that merely *names* what it rewrites: a documentation page shows `Http.get()` in a
sample, and that sample is not a call. `maskNonCode` asks the parser what is code (JavaScript,
TypeScript and JSX) and sets the rest aside:

```ts
import { maskNonCode } from '@stone-js/cli'

const masked = maskNonCode(source, 'Page.tsx')

if (masked !== undefined) {
  // Strings, template text, regular expression bodies, comments and JSX text are placeholders here;
  // `${ ... }` expressions and module specifiers are still code.
  const rewritten = masked.restore(rewrite(masked.code))
}
```

It returns `undefined` for a file that does not parse, and the right move is to leave that file alone.
The CLI uses the same reading to tell a file that *declares* an app-level decorator (`@StoneApp`,
`@Configuration`, ...) from a page that only shows one as text: see `declaresAppLevelDecorator`.

To cut the imports of some modules out of a file, and what depends on them, `removeModuleImports`
reads the file as a syntax tree and rewrites only what really refers to the removed names, where a
pattern over the text can only guess where an import ends and what is a use:

```ts
import { removeModuleImports } from '@stone-js/cli'

const rewritten = removeModuleImports(source, 'Page.tsx', specifier => specifier === 'node:fs')

if (rewritten !== undefined) {
  // The source without `import ... from 'node:fs'`, `import 'node:fs'` and `import('node:fs').then(...)`,
  // and with the names they bound rewritten: a call, `new`, a member or a plain use becomes `{}`.
}
```

What it does, and does not, touch:

- Every form of import goes: default, named, aliased (the local name is the one rewritten), namespace,
  side-effect, and the dynamic `import('x')` with the chain hung on it. An `import type` stays.
- A name is rewritten where it is *read*, never where it is only *written*: a property after a dot, a
  member or key in a declaration, a label and an enum member are left alone, and so is a name that a
  parameter, a variable, a function, a class or a `catch` binding declares again around the use. A
  shorthand property `{ join }` reads the binding, and becomes `{ join: {} }`.
- A removed type (`next: Next<A, B>`, `x as Removed`, `typeof Removed`) becomes `{}`; a removed name is
  dropped from an `implements` clause and from the `extends` clause of an interface. A decorator of a
  removed module is removed.
- A removed call that starts a statement takes the chain hung on it (`proc\n  .on('exit', f)` becomes
  `{}`), so what is left parses and does not throw; after it, `0, {} || fallback()` keeps the
  statement a statement.
- A re-export (`export { A, B as C } from 'x'`) and the export of a name a removed import brought in
  become `export const A = {}, C = {}`, so a file that imports them still builds. `export * from 'x'`
  goes, and a type-only export stays.
- JSX tags (`<Removed />`, `<Removed.Part />`) are left as they are: a tag cannot hold an object.

It returns the source itself when there is nothing to remove, and `undefined` for a file that does
not parse, or whose rewrite would not: leave that file alone. The browser build of
`@stone-js/use-react` uses it to remove the modules of `stone.builder.browser.excludedModules`.

## How the build reads your project

Nothing has to be configured for `stone build` to know how to build your application. When
`stone.config` and the command line say nothing, the CLI reads the files under `app/` and decides
from what they **declare**:

| Decision | What it looks for |
| --- | --- |
| Declarative or imperative | a class decorated with `@StoneApp()`, with `@stone-js/core` imported in the same file |
| Client-side or server-side rendering | `@stone-js/browser-adapter` imported, alone (client) or next to another adapter such as `@stone-js/node-http-adapter` (server) |
| Lazy views | `@stone-js/router` imported, and either `@Routing()` on a class or `routerBlueprint` used. Only read when `lazy` is left unset: the default configuration turns lazy views on |

These are facts about the program, read from its syntax tree (JavaScript, TypeScript and JSX), not
words found in the text. A documentation page that shows `@StoneApp()` in a code sample, or the
imports of an adapter in a string, a template, a comment or JSX text, mentions every one of those
names and declares none of them, so it changes nothing. Imports count in all their forms: `import`,
`export ... from`, `import('x')`, `require('x')` and the `import('x')` of a type.

A file that does not parse is judged by its text, exactly as it was before the files were read as
programs. Pin a decision yourself in `stone.config` (`lazy`, `imperative`, `rendering`) and the files
are not read at all.

The rendering strategy is inferred file by file, and the project is client-side as soon as one file
imports the browser adapter alone (that is tested first), server-side as soon as one imports it next
to another adapter. If you keep a browser-only entry and a server entry together in `app/`, set
`rendering` explicitly.

## Build targets: own your build

A plugin can go further and own a build outright. The CLI knows *when* to call a builder and
nothing about what it does, so a module decides how its own applications are built:

```ts
import { defineBuilderConfig } from '@stone-js/cli'

export default defineBuilderConfig({
  builders: {
    acme: {
      target: 'acme',
      priority: 20,
      match: (blueprint, event) => true,      // detection only; --target wins over this
      resolver: (context) => new AcmeBuilder(context),
      devMode: 'self-hosted',                  // your dev server reloads itself
      previewEntry: (blueprint) => 'dist/acme.mjs'
    }
  }
})
```

Then `stone build --target acme`, `stone serve acme`, `stone preview acme` all drive it. Every
step (`build`, `dev`, `preview`, `console`, `export`, `watchFiles`) is optional, and a command
tells the user plainly when a target does not support the one it needs.

The two targets the CLI ships with, `react` and `server`, are registered through this exact key.
Precedence when nobody names one: `--target`, then `stone.builder.target`, then each target's
`match` in priority order, with the backend target answering last.

## Installation

```bash
npm install -g @stone-js/cli
```

You can also use it locally via `npx`:

```bash
npx stone
```

Once installed, try:

```bash
stone --help
```

## Learn More

This package is part of the Stone.js ecosystem, a modern JavaScript framework built around the Continuum Architecture.

Explore the full documentation: [https://stonejs.dev](https://stonejs.dev)

## API documentation

* [API](https://stonejs.dev/api)

## Contributing

See [Contributing Guide](https://github.com/stone-foundation/stone-js-framework/blob/main/CONTRIBUTING.md)