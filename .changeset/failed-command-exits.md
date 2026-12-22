---
"@stone-js/cli": patch
---

fix(cli): a command that fails ends the process, whatever the error was

```
$ stone build
✗ Build failed in 51ms
[vite:react-babel] app/broken.ts: Unexpected token (1:13)
… and the process never ends
```

A failed `stone build` of a React application (`csr`, `ssr` and `ssg`) printed its error and then stayed alive until something killed it: 60 to 90 seconds measured before a test harness gave up. A deploy script under `set -e` or a CI job waits on it for as long as its own timeout. The exit status was already right (`1`); the process just never got to deliver it.

Setting a status only takes effect once the event loop drains, and the React build does not drain. To read the routes out of the pages, the build loads its own views bundle in the CLI process, and that bundle embeds `react-dom/server.browser`, which opens a `MessageChannel` and never closes it. Measured, that port is the only resource still active after a failed build has printed its error. The comment in `ConsoleErrorHandler` blamed Vite and esbuild, which leave nothing behind, and the successful React build already works around the same port by exiting on purpose.

The handler that exits on purpose existed, but it was registered for `CliError` only. A Babel or Rollup error is not a `CliError`, so it fell through to the adapter's handler, which prints it, resolves the status, and leaves the process to end by itself. `ConsoleErrorHandler` is now the `default` handler of the CLI, so every command ends the same way whatever it failed with.

What changes for you:

- A failed build exits with `1` within seconds instead of hanging. Nothing else about the status changes.
- An error that is not a `CliError` (a bundler's error, a defect in a command) is printed as `✖` followed by its stack, once, instead of the adapter's log line with the error object dumped under it. A `CliError` still prints only its message, and a cancelled prompt still ends with `0`.
- `stone dev`, `stone preview` and `stone test` end the same way when their own step fails, and `stone build` of a backend target is unchanged.

The commands that succeed are untouched: the forced exit only runs on the error path.
