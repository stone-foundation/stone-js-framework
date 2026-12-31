---
"@stone-js/use-react": patch
---

fix(use-react): a built SSR server serves the files of its own build, wherever it is started from

A server built with `stone build -r ssr` resolved its static files against `process.cwd()`, so the directory it was started from decided what it served:

- Started from the project root (`node dist/server.mjs`, the command the documentation and a container's `CMD` usually give), `/assets/<bundle>.js` and the stylesheet answered 404. A server-rendered page arrived without its JavaScript and its CSS.
- From the same directory, the server answered for the whole project: `/package.json`, the application sources under `/app/`, the server bundle at `/dist/server.mjs`, and any file left beside them.
- Started from `dist/`, it worked, which is why nobody saw it.

The generated server entry now sets `stone.http.files.rootDir` to the directory the entry itself lives in, which is the client output (`index.html`, `assets/`). The value is read from `import.meta.url` when the server starts, so it follows `dist/` when it is copied into an image or onto another machine, and no longer depends on where the process was launched. An application that sets `stone.http.files.rootDir` itself keeps what it set.

When no `stone.http.files.rootDir` exists at all (a hand-written server entry without the `// %blueprint%` marker, or an application booted in-process by a test), the SSR static file middleware now serves nothing, where it used to serve the working directory. An application that relied on that must set `stone.http.files.rootDir`.

An SSR application that was started from its project root, or that sits behind a process manager, should update: its assets are served again, and its sources no longer are.

The new tests build a real SSR application with the workspace packages, start the built `server.mjs` as a real process from the project root, from `dist/`, from an unrelated directory and from a copy of `dist/` made elsewhere, and ask for the client bundle and for project files over HTTP. A second build sets `stone.http.files.rootDir` in the application and checks that it still wins.
