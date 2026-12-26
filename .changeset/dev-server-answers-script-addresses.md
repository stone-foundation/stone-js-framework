---
"@stone-js/use-react": patch
---

fix(use-react): `stone dev` serves the environment script where the build does, answers an unknown script with a 404, and sees a page added while it runs

Three things went wrong in the development server of a React application.

- **The environment script was a 500 at the address the built application uses.** The build writes `dist/env/environments.js` and names `/env/environments.js` in the page. `stone dev` kept its copy at `.stone/environments.js` and named a relative `environments.js`, so a page that names the script itself (a `head()` that adds it, a hand-written template) worked built and failed in development. The script is now written to `.stone/env/environments.js` and named `/env/environments.js`, the same as the build. `stone dev` no longer writes `/environments.js`, an address that never existed in production.
- **An address ending in `.js`, `.ts`, `.tsx`, `.mjs`, `.jsx` or `.mjsx` that is not a file was a 500.** The plugin that strips the excluded modules read every such address from disk before checking it exists, so a mistyped `<script src>` ended in `ENOENT` and Vite's error overlay. It now leaves what is not a file to Vite, and the server answers 404: the script is not there. Any other address is unchanged, so a deep link of the application still gets the application shell.
- **A page added while `stone dev` runs was not found until it was restarted.** The entry point collects the application with `import.meta.glob`, and the application folder is outside the Vite root, so nothing watched it for new files. The server now watches the folder the glob starts from (`app` by default, the folder of `stone.builder.input.all` otherwise), and a new page is collected, with a reload, as it is saved.

An application that links `/environments.js` by hand in development should link `/env/environments.js`, which is also the address that works once it is built.
