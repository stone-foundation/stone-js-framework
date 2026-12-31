---
"@stone-js/cli": patch
---

fix(cli): a signal ends the CLI the way its command needs, and `stone dev` no longer leaves its server running

```
$ stone build &          # a SIGTERM arrives in the middle of the build
$ wait; echo $?
0                        # a half-written dist/, reported as a success
```

`bin/stone.mjs` ended the process with status `0` on every `SIGINT` and `SIGTERM`, before any command had a say. Two things followed from it:

- **An interrupted build was a success.** A `SIGTERM` in the middle of `stone build` (a CI timeout, a supervisor, `kill`) ended with `0` and an incomplete `dist/`, so a script under `set -e` carried on with it. The same `0` overwrote the `1` of a build that had already failed and was stuck.
- **`stone dev` left its server running.** The parent ended with `0` in about a second, and the server it had launched (`.stone/server.mjs dev`) stayed up with no parent. `ProcessManager` has its own `SIGINT`/`SIGTERM` handlers that stop the child, but the entry point's handler was registered first and left the process before they could run.

The status of a signal is not the same for every command, and the command knows which it is, so the decision now lives in one place (`src/shutdown.ts`) instead of in a handler that cannot tell:

- **The entry point installs the default**, `listenForShutdown()`: the process leaves with `128 + the signal number`, 130 for `SIGINT` and 143 for `SIGTERM`, which is what a shell reports for a process a signal killed. An interrupted build is an interruption, never a success.
- **A command that keeps something running takes its stop over**, `ownShutdown(stop)`: it stops what it launched, waits until it is gone (forcing it with `SIGKILL` after five seconds if it ignores the request), and leaves with `0`. That is `stone dev` (also when the signal arrives during its first build), `stone preview`, `stone test --watch` and `stone typings --watch`: a server or a watch that is stopped did what it was asked, and a status other than `0` there only makes `npm run dev` print an error report. A second Ctrl+C while the stop is in progress is ignored rather than leaving the server behind.

What changes for you:

- **Visible, and the one thing to check in a script:** an interrupted `stone build`, and an interrupted one-off `stone test` or `stone typings`, now end with 130 or 143 where they used to end with `0`. A script that read the `0` of an interrupted build as success was reading the wrong thing, but it will see the difference.
- After `Ctrl+C` or `SIGTERM` on `stone dev`, nothing is left listening on the port. Nothing changes in the status (`0`).
- `stone preview` runs through `ProcessManager` now, so it shares the same stop, with the same `SIGKILL` fallback.
- New exports from `@stone-js/cli`: `listenForShutdown`, `ownShutdown` and `stopChild`. `ProcessManager` accepts a `cwd` option.
