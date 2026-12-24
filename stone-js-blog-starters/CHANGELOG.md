# @stone-js/blog-starters

## 0.8.21

### Patch Changes

- 407f9ce: fix(create): a project scaffolded from the published starters has its .gitignore

  `npm pack` never includes a `.gitignore`, wherever it sits in a package. The published `@stone-js/starters` and `@stone-js/blog-starters` tarballs therefore had none, and a project made with `npm create @stone-js` started without one. Its initial commit (`stone init` runs `git add .` after installing the dependencies) then contained the whole of `node_modules`: 11,620 files out of 11,627 for the basic service starter.

  The two starter packages now stage each starter's `.gitignore` as `_gitignore` around a pack (`prepack` copies, `postpack` removes), and `materializeStarter` gives the file its name back, in place, for every starter including the nested ones of the monorepo starter. A starter linked from git or a local folder keeps its real `.gitignore`, which wins if both exist. A starter with no ignore file at all gets a safe default (`node_modules`, `dist`, `.stone`, `.env`, `coverage`, logs), so a project never starts without one.

  The staged copies cannot leave the working tree dirty: `postpack` removes them, `prepack` clears any a failed pack left behind, and the repository's `.gitignore` lists `_gitignore`.

  The new tests pack a starter package with the real `npm pack`, install the tarball, and scaffold a service starter, a React starter and a monorepo starter from what npm installed. Without the change the same tests fail with the missing `.gitignore`.

## 0.8.20

## 0.8.19

## 0.8.18

## 0.8.17

## 0.8.16

## 0.8.15

## 0.8.14

## 0.8.13

## 0.8.12

## 0.8.11

## 0.8.10

## 0.8.9

### Patch Changes

- f6d9fe4: fix(build): published declarations carry explicit `.js` extensions

  Our sources are bundler-style (extensionless relative imports) and `tsc` reproduces what they wrote. In a published ESM package with an `exports` map, a consumer on `moduleResolution: nodenext` cannot resolve those specifiers, so the types of everything they re-export become **invisible**. The reported symptom was misleading: `error TS2305: Module '"@stone-js/use-react"' has no exported member 'useContainer'`, which reads as "the hook does not exist" rather than "the module was not resolved". A pilot project hit it on `@stone-js/use-react` and worked around it with `moduleResolution: "bundler"`, which is right for bundled code but wrong for a pure Node ESM consumer.

  The shared build now rewrites relative specifiers in every emitted declaration (`<file>.js`, or `<dir>/index.js` for a directory), and the generated barrel emits them the same way. `@stone-js/use-view`, which carries its own rollup config, was wired to the same plugin.

  Verified across 635 declaration files: zero extensionless relative imports, and a `moduleResolution: nodenext` consumer importing `useContainer` / `useBlueprint` typechecks clean where it previously reported 138 errors. A `pnpm run check:dts` guard runs in CI right after the build so this cannot regress, including for a package that grows its own build config.

## 0.8.8

## 0.8.7

## 0.8.6

## 0.8.5

## 0.8.4

## 0.8.3
