---
"@stone-js/filesystem": patch
"@stone-js/cli": patch
---

fix(filesystem): `importModule` reports a module that is there but broken, instead of answering as if it were absent

```
$ cat stone.config.mjs
export default {            # a typo: the file does not parse
$ stone build
...                         # no error, no mention of the file: the defaults ran
$ echo $?
0
```

`importModule` swallowed **every** error of the module it imported. A `stone.config` or `rollup.config` with a syntax error, an exception while it runs, or an import inside it that cannot be resolved was taken for a file that does not exist, so the CLI went on with its defaults: a build the developer did not ask for, with no word about why.

Now the answer is only silent about the one case that is an answer, **there is no file at that path**, which resolves to `undefined` as before (that is how an optional `stone.config` stays optional). Anything else the module does wrong rejects with the original error. The check is on the path, not on the error code: Node reports a missing file and a missing import inside an existing file with the same `ERR_MODULE_NOT_FOUND`.

The path is now turned into a URL with `pathToFileURL`, so a project in a directory whose name holds `#`, `?` or `%` loads its modules instead of silently not finding them.

What changes for you:

- A `stone.config.mjs` or `stone.config.js` that cannot be loaded now stops the command with `Cannot load ./stone.config.mjs: <the reason>` and a failing status. A `rollup.config.mjs` or `rollup.config.js` that cannot be loaded stops the build the same way, instead of leaving the default Rollup configuration in place. A project with no `stone.config` is unchanged.
- A first-party plugin that advertises a CLI module which does not load is still skipped, as the plugin loader documents: a plugin is an extra, and a broken dependency must not break the build. That is the one caller that relied on the silence, and it now asks for it explicitly.
- If you call `importModule` yourself and relied on getting `undefined` for a module that exists but fails to load, catch the rejection. A path with no file still gives `undefined`.
