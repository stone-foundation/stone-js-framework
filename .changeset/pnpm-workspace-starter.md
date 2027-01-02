---
'@stone-js/cli': patch
---

**A starter that is a pnpm workspace can be scaffolded, and a project with nothing to add is installed (`@stone-js/cli`).** `monorepo-declarative` is a pnpm workspace. With the defaults (`npm`, Vitest) `stone init` installed it with npm, which does not read `pnpm-workspace.yaml`, so no package of the workspace got its dependencies; with pnpm chosen it stopped on `ERR_PNPM_ADDING_TO_ROOT` after the files were written. A folder that holds a `pnpm-workspace.yaml` is now installed with pnpm (with a notice when another manager was chosen), the modules and the test runner are added to the root of the workspace, every package under it is installed, and the commands printed at the end name pnpm. A project with no module and no test runner to add used to end with nothing installed: it is installed now.
