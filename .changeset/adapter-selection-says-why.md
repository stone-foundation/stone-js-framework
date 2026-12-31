---
"@stone-js/core": patch
"@stone-js/mcp-dev": patch
---

feat(core): the start writes which adapter was kept and why (SJ-70)

When several adapters are registered, the core keeps one: the only one, else the one marked `current: true`, else the alias that was requested, else the platform that was requested, else the one marked `default: true`. A developer who found the wrong adapter running had nothing to read. The selection now writes one line at the `info` level, for example ``Adapter selected: node_http, it is marked `default: true` and the requested platform "aws_lambda" matches no adapter.`` The default log level is `error`, so the line is silent until the level is `info`. An application with a single adapter has no choice to explain and writes nothing. The selection itself is unchanged, and the line says nothing about a platform: it names the alias or the platform the adapter carries, as data.

The pilot (SJ-70) asked for the opposite of what this documents: an adapter marked `default: true` that loses to the runtime it finds itself in. That stays refused, by design: an explicit default wins over detection everywhere, because a rule that depends on where the code runs is a rule nobody can read from the code. The documentation says so in the adapters page, in the superposition page, in the README of `@stone-js/node-http-adapter` and in the adapters skill of `@stone-js/mcp-dev`: `default: true` chooses the adapter everywhere, including in a runtime where another adapter would have marked itself the default, and to run different adapters in different environments the default goes in the configuration of each environment. The skill also listed the platform before the alias; the core reads the alias first, and the skill now says so.
