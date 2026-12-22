---
"@stone-js/cli": patch
---

fix(cli): `stone dev` ends with a failure when its first build fails or when its server is killed, instead of ending with `0`

```
$ stone dev              # a backend target, the first build fails
✖ Build failed
$ echo $?
0                        # a dev server that never started, reported as a success
```

```
$ stone dev              # self-hosted target; the server is killed with `kill -9`
$ echo $?
0                        # the same `0` as a Ctrl+C
```

`stone dev` reads as a success to a script, a task runner or `npm run dev`, and it said `0` in two cases where it was not one:

- **The first build failed (supervised targets, such as a backend app).** The command printed `Build failed`, and then returned, so the process ended with `0` having started nothing. It now ends with `1`, prints the reason once, and launches no server. A failed rebuild while the dev server is running is unchanged: it is reported and the watcher keeps waiting for the next change.
- **The server was killed by a signal (self-hosted targets, such as React with Vite).** A child that a signal ended has no exit code, and the CLI mirrored `code ?? 0`, so a server killed by the out-of-memory killer, by `kill -9`, or by a crash ended the CLI with `0` and without a word. The CLI now tells the two apart by the signal. `SIGINT` and `SIGTERM` are what a developer, a terminal or a supervisor sends to stop a server, so they stay a stop and end with `0`, as when the CLI itself is asked to stop. Any other signal is something ending the server: the CLI says `The dev server was killed by SIGKILL.` and ends with `128 + the signal number` (137 for `SIGKILL`), which is what a shell reports.

A supervised server that is killed by such a signal is now reported as well (`Server was killed by SIGKILL. Waiting for changes to restart…`), where it used to restart silently on the next change.

What changes for you:

- A script that runs `stone dev` and read `0` after a failed first build, or after the server was killed, now sees `1` or `128 + n`. Stopping the dev server with Ctrl+C or `SIGTERM` still ends with `0`.
- `ProcessManagerOptions.onExit` now receives the signal as a second argument: `(code, signal) => void`. A callback that only takes `code` keeps working.
