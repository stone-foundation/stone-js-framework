---
"@stone-js/cli": patch
---

fix(cli): `stone dev` stops the application it started when it is stopped

A `stone dev` that received `SIGINT`, `SIGTERM` or `SIGHUP` exited and left its application running, with the port still busy. The next `stone dev` then failed with `EADDRINUSE`, or worse, answered from the old build.

The entry point (`bin/stone.mjs`) exited on those signals before anything else could react: its listener was added first, so it ran first, and `ProcessManager`'s own handler, the one that stops the child and waits for it, never ran. Ctrl+C in a terminal hid it, because the terminal signals the whole process group and the application stopped on its own. A signal sent to the parent alone (a process manager, a container stop, a CI timeout, `kill`) did not.

- The entry point no longer exits underneath a command that supervises a process. `ProcessManager` marks its handler, the entry point leaves the shutdown to it, and the parent exits only once the child is gone. A second signal still leaves at once.
- `ProcessManager` handles `SIGHUP` too (a closed terminal), and waits for a child after `SIGKILL` instead of assuming it is dead. A signal that arrives while a restart is waiting for the old child waits for that child as well.
- Whatever way the parent leaves (a second signal, `process.exit`, a crash), a child still running is killed on the way out. It only ever signals the processes it spawned, never one found by name or by port.

The new test starts a real `stone dev` on a tiny application, signals it, and checks that the child is gone before the parent is, that the port is free, and that a process `stone dev` did not start is left alone. Windows has no `SIGTERM` to handle (the child is terminated outright), so that test runs on POSIX only.
