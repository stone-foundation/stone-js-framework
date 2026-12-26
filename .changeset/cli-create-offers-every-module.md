---
"@stone-js/cli": patch
---

fix(cli): the create questionnaire offers every module a new application can opt into

**Five published modules could not be picked in `npx @stone-js/create`.** The questionnaire lists
the modules by hand, and `@stone-js/config-source`, `@stone-js/filesystem`, `@stone-js/rate-limit`,
`@stone-js/notifications` and `@stone-js/mcp` had never been added to it. An application that
wanted one had to install it after the scaffold, with nothing in the prompt to say it existed.

They are offered now, each next to the modules it belongs with: config sources and the filesystem
with the core modules, rate limiting with authorization, MCP with OpenAPI, and notifications with
the other infrastructure modules.

What stays out is deliberate, and now written down and tested. `@stone-js/testing` and
`@stone-js/mcp-dev` are development tools, every starter already carries the first as a
development dependency, and a module picked here is installed as a runtime dependency. Starter
packs, the CLI, and the building blocks that come with a module or an adapter (`core`, `config`,
`pipeline`, `service-container`, `http-core`, `browser-core`, `use-react-core`) are not offered
either. A new test compares the questionnaire with the packages the workspace publishes, so a
module that ships without being offered, or excused, fails the suite instead of going unnoticed.
