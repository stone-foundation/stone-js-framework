---
"@stone-js/cli": patch
---

fix(cli): `stone.env` follows the command that is running

`stone.env` defaults to `production` and nothing ever changed it, so an application running under `stone dev` reported `production`. Anything that reads `stone.env` was affected, including the `stone_app` introspection tool of `@stone-js/mcp-dev`, which showed a development server as a production one.

The kernel must not read `NODE_ENV` (it also runs in a browser and on edge runtimes), but the CLI knows which command is running. `stone dev` (and its alias `stone serve`) now contributes `development`, as a generated module joined to the application's modules like every other build contribution.

The value is contributed as a configuration at the lowest priority (`ConfigurationPriority.Sources`), not as a raw blueprint statement: a raw statement lands in the entry's own `configure` step, which runs after every application configuration and would override what the application chose. At the lowest priority, every application configuration runs after it, so a value the application sets itself is never overridden, in either direction. It also only replaces the framework default (or the absence of a value), so an `env` such as `test` declared on `defineStoneApp` or `@StoneApp` stays.

`stone build` adds nothing: a production build keeps the default, `production`, and carries no code that decides otherwise. `stone preview` and custom commands imply nothing either.

One case cannot be told apart: an explicit `production` declared on `defineStoneApp` or `@StoneApp` is the same value as the default once the two are merged, so `stone dev` replaces it. To keep `production` under `stone dev`, set `stone.env` in a `@Configuration` or `defineConfig`. The Environment page of the documentation says so.

An application that wants development under `stone dev` needs to do nothing. One that relied on `stone.env` being `production` under `stone dev` should pin it in a configuration.
