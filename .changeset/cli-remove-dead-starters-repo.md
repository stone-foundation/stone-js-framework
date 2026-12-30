---
"@stone-js/cli": patch
---

chore(cli): remove the `startersRepo` create option, which nothing ever read

`CreateAppConfig` declared a `startersRepo` option, defaulting to the starters git repository, and
`stone.createApp.startersRepo` looked like the way to point the scaffolder at a repository of your
own. It was not: nothing in the CLI read it. Starters are resolved from the `@stone-js/starters`
package by default, or from the links given with `--starters` (or `stone.createApp.starters`), and
setting `startersRepo` changed none of that. A setting that silently does nothing is worse than no
setting, so the field is gone from the `CreateAppConfig` type and from the defaults.

Nothing changes at run time, since the value was never used. If you set `startersRepo` somewhere,
delete it and pass the repository as a link instead, for example `--starters github:owner/repo`. If
your own TypeScript code reads or writes `CreateAppConfig['startersRepo']`, it stops compiling
until you drop that line.
