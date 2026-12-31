---
"@stone-js/http-core": patch
"@stone-js/use-react": patch
---

fix(use-react): the built server no longer serves its own bundle

`stone build` writes the client and the server into the same `dist/` folder, and the built server serves that folder. So `/server.mjs`, the chunks it loads (`/assets/server-*.mjs`) and their source maps were downloadable from the application that runs them: the source of the routes, the validation and everything bundled with them, to anyone who asked.

The server build names its output and writes nothing else, so the generated server entry now tells the static file middleware not to serve those names. It adds them to `stone.http.files.ignore` instead of setting it: a static root the application chooses with `stone.http.files.rootDir` still wins (and the bundle is still not served if the root is the project), and an `ignore` list of its own adds to ours. The build layout is unchanged, so `node dist/server.mjs`, Dockerfiles and `stone preview dist/server.mjs` keep working.

In `@stone-js/http-core`, the static file middleware gains `stone.http.files.ignore`: paths or patterns (`*` within a path segment, `**` across segments), relative to the root unless absolute, compared case-insensitively against the file the request resolved to (so `/./server.mjs`, `/assets/../server.mjs` and `/SERVER.MJS` are the same file as `/server.mjs`). It also stops serving dotfiles (`.env`, `.git/`, `/.well-known/`), unless `stone.http.files.download.dotfiles` is `'allow'`. They were already refused by the response, but as a `500` that carried the headers of the file it refused (its name, its tag and its date). They are now a plain `404`.

If you deploy today: a request for `/server.mjs`, `/assets/server-*.mjs` or any of their `.map` files is now a `404`, and so is any path with a segment that starts with a dot. Nothing else changes: the page, its stylesheet and script, the rest of `dist/` and your routes are served as before. Known limit: `/.well-known/` was not served before either (the response refuses dotfiles by default); to serve it set `stone.http.files.download` to `{ dotfiles: 'allow' }`.

The new tests build a mixed application with the real `stone` binary, start the built server from the project root and from `dist/`, and request every file of `dist/` (the server's own, under other spellings of their paths, and the client's); the middleware's rules are tested on a real folder.
