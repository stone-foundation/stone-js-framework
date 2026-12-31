---
"@stone-js/cli": patch
"@stone-js/mcp-dev": patch
---

refactor(cli): a plugin reads the canonical command name, and `stone init --starters` is `--from`

**`StonePluginContext.command`** carried whatever the user typed after `stone`, so `stone dev`, `stone serve` and `stone p` reached a plugin as three different words, and a plugin that compared against `'preview'` missed `stone p`. It is now the name the command is registered with: `serve` for `stone dev`, `build` for `stone prod`, `preview` for `stone p`. A word that matches no registered command (a script of the project) is passed through as typed. The JSDoc listed `'dev'`, which was never the registered name.

`@stone-js/mcp-dev` read the typed word, so `stone p` did not publish the app context. Its `DEV_COMMANDS` is now `['serve', 'preview']`.

**`stone init`**: `--starters <link,link>` (short form `-s`) is `--from <link,link>` (`-s` stays). `--starters` is no longer read; since the argument parser ignores an unknown flag, `stone init` now stops with a message that names `--from` rather than scaffolding from the default pack without the link. `--starter <id>` is unchanged.

### Breaking

- Before: a plugin received `context.command === 'dev'` for `stone dev`. After: `'serve'`. Compare against registered names only (`build`, `serve`, `preview`, `export`, `typings`, `init`, `list`, `cache`, `test`).
- Before: `stone init my-app --starters @stone-js/blog-starters`. After: `stone init my-app --from @stone-js/blog-starters`. With `npm create`: `npm create @stone-js@latest my-app -- --from @stone-js/blog-starters`.
- Before: `DEV_COMMANDS` of `@stone-js/mcp-dev` was `['dev', 'serve', 'preview']`. After: `['serve', 'preview']`.
