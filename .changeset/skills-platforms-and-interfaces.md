---
"@stone-js/mcp-dev": patch
---

docs(mcp-dev): the skills for the platforms and the interfaces are written from what was run

The `stone-js-adapters` skill taught where an app can run and nothing about what goes wrong there: how a failed invocation surfaces on a function platform, what each adapter imposes, why a cold start of a bundled app can fail on a missing client. An agent that loaded it had no answer for a Lambda that swallowed an error.

The package now ships six skills for them, each checked by tests that run its snippets against the real packages instead of being read by a person:

- `stone-js-adapters` is rewritten: choosing and stacking adapters, what each one imposes, how a failure surfaces on each platform.
- `stone-js-faas` covers the function platforms: rejection against a returned value, `rethrowOnError`, a kernel and a container rebuilt on every invocation, triggers that are not HTTP and are routed by key, request bodies refused with 400 or 413, externals and the `Cannot destructure property 'SSMClient'` error, and testing with `stoneApp({ modules }).run()`.
- `stone-js-react` covers pages, layouts, `head()` and the SEO contract, the three render modes, `index.html` and its tokens, `StoneLink` by route name, error pages and guards, stale lazy chunks, what a layout sees after a navigation in the browser, and testing a view.
- `stone-js-i18n` covers `@I18n()`, the catalogs, the language a request gets, and the pitfalls the tests found: a locale cookie answers 500, `blueprint.set(i18nBlueprint)` drops every catalog, `event.locale` is never the resolved language.
- `stone-js-mobile` covers a React Native or Expo app: the order of the entry file, `withStone`, screens, navigation, deep links, and testing under Node and jsdom. What needs a device is listed as a known limit, not taught as reliable.
- `stone-js-modules` covers enabling, configuring and debugging the optional modules.

Every description now says what the skill explains and when to load it, in the third person, and is valid YAML. A new `tests/skills.spec.ts` guards the form of these skills (frontmatter, length, references, no dead links).

To run these recipes the package has the adapters, the React packages, `@stone-js/i18n`, `@stone-js/testing`, `react`, `react-dom` and `jsdom` as development dependencies. Nothing changes at run time for an application that uses `@stone-js/mcp-dev`.
