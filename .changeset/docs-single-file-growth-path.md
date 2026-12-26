---
"@stone-js/starters": patch
---

docs(starters): the basic React starters say what to do when the router arrives

`basic-react-declarative` and `basic-react-imperative` are one file on purpose, and they ship with `lazy: false` so that single `app/Application.tsx` builds. Nothing told a user who then adds the router what changes: lazy views are turned on by auto-detection as soon as the router is used, they split every `.tsx` file off the startup set, and an application declaration left in a `.tsx` file either stops the build (a declaration made with decorators) or builds and then never starts in the browser (one made with `define*` blueprints).

Both READMEs now carry a short "Adding the router?" section: keep the application's own declarations in `app/Application.ts`, a file without JSX, keep views in `.tsx`, and do that before removing the `lazy: false` pin. It links to the new "Growing a single-file app" section of the routing documentation.

The starters themselves are untouched: still one file, still no router.
