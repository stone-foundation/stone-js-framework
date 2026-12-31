---
"@stone-js/create": patch
"@stone-js/cli": patch
"@stone-js/node-cli-adapter": patch
"@stone-js/use-react": patch
"@stone-js/use-react-core": patch
"@stone-js/use-view": patch
---

fix(cli): the scaffolder, the typings check, the Vite export, the browser bundle and the page contract do what they say

Ten defects found by running the tools on real projects, each now covered by a test that runs the real thing.

`pnpm dlx @stone-js/create` failed with `spawn stone ENOENT`: it started a `stone` binary looked up on the PATH, and a project that has not been installed has none. It now starts the CLI it depends on. `stone init` also writes the project name in `package.json` (a scoped name as typed, any other as the directory name made valid for npm) instead of leaving the id of the starter.

`stone typings` failed under pnpm, which writes `.bin/tsc` as a shell script that Node cannot run. The compiler is now found as `typescript/bin/tsc`, in the project and else in the CLI, and a missing one says how to install it. `stone export vite` failed with ENOENT because the file it copies was never built; it is now shipped as `vite.config.js` in the package.

`StoneClient`, `StonePage` and `StoneServer` were `undefined` at runtime in the built `@stone-js/use-react-core`, because its build skipped `.tsx` files. `react-dom/server` was loaded by every browser page: it is now imported where the server renders, and the default Vite config keeps it out of the `vendor` chunk. On the SPA lab app the code loaded at start drops from 566,711 to 360,711 bytes (172,391 to 109,277 gzipped). `getServerContent` is now asynchronous, which only matters to code that calls it directly.

`stone build -r ssg` found the routes of the pages only when the views were lazy; it now reads them in both modes. `@Page('/path', { headers })` had no effect and is now applied to the response, before the handler runs, so a header the handler returns still wins. A handler that returns `{ data, total }` hands the page only `data`, which is the documented contract for `@PageStatus`, but nothing said so: in development a warning now names the keys that are left out. A function used as a head value was written with its source code: it is now left out, with a warning in development. The comment of `runServerLoader` said it never throws; on the client it does, and the comment now says so.

`stone deploy --help` printed the help of the CLI, because yargs answered it before the command reached the application's own console: a task the program does not know is now handed to its wildcard command with its flags. A command declared without an alias answered any event that carried no task, ahead of the wildcard command, because `undefined === undefined`; an event with no task now matches nothing.
