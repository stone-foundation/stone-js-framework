---
"@stone-js/mcp-dev": patch
---

feat(mcp-dev): the assistant is told what models get wrong with Stone.js, as a never X, always Y list

Models do not know Stone.js yet, so they write the API they expect: `event.get('body')` for the request body, a route on the application class, a service injected by type. Each of these compiles or boots and then fails somewhere else, with no message that names the cause. The context file `stone mcp --init` writes explained the framework and had no list of these traps.

There is one now, in one data module, `src/pitfalls.ts`: at most fifteen entries, the likeliest first, each `{ id, never, always, why, evidence }`. `never` and `always` are one line each, and `evidence` names the source or the test that proves the rule. The entries are:

- `event.get(key)` is a field named `key` (route params, body, query, metadata), not the request: use `getBody()`, `getParam()`, `getHeader()`, `getCookie()`, `getUser()` and `query`.
- A route declared on the `@StoneApp` class, or on a class without `@Controller()` or `@EventHandler()`, is never registered and answers 404.
- A service is injected by destructuring a registered alias, not by type: a parameter property keeps the container and fails at its first use, and `@Service()` without an alias registers no name.
- Each name has one home (`StoneApp` in the core, `Controller` and `Get` in the router), and there is no `@Inject()`.
- No `reflect-metadata`: the decorators keep their data on `Symbol.metadata`.
- Tests run with `npx stone test`, not bare `vitest`, and `experimentalDecorators: true` stays in `tsconfig.json` for the checker while the runner turns it off for esbuild.
- An application needs an adapter, there is no server to write, and the files under `app/` are discovered by their exports, so an unexported class is never registered.
- A test boots the application with `createTestApp()`, because a handler called by hand passes where the kernel answers 500.
- A bare value answers 200, and an object with a `statusCode` is read as response options, so `{ statusCode: 201, body }` answers an empty 201.
- No state between events, the route option is `validation` (not `validate`), the validated value is read with `getMetadataValue('validatedBody')`, a configuration bucket is not replaced with `set('stone.i18n', { ... })`, and a function-form handler never receives the container.

Three readers draw on that list and on nothing else, so they cannot drift: the **Pitfalls** section of the context file (inside the managed block, never outside it, and not duplicated when the command runs again), the `stone_best_practices` tool (which now returns `{ pitfalls, text, conventions }`: the entries, the same text the context file carries, and the framework conventions that are not a trap), and the Pitfalls section of `stone_brief`. `stone_search` finds them too, and the instructions the server hands the assistant when it connects tell it to call `stone_best_practices` before it writes code. The best practices that became pitfalls moved there, so a rule is stated once.

The `stone-js` skill points to the list instead of repeating it. Writing it showed that the skills taught two of the traps: the minimal app put `@Get` on the `@StoneApp` class (which answers 404) and read the request with `event.get('body')` and `event.get('params').id`, and it said never to use `experimentalDecorators` although the starters need it for the checker. The `stone-js` and `stone-js-routing` skills now show an application that boots and answers.

The list is tested like the code it describes. Every `evidence` path must exist. Each rule that a running application can show is run on one, on the real kernel, router and container (`event.get('body')` returns the field named `body`, a route on the application class answers 404, a parameter property answers 500, `{ statusCode: 201, body }` answers an empty 201, and so on), and the two that need `@stone-js/validation` are listed as proven by its source. The generated context file contains every entry word for word, running `stone mcp --init` again does not duplicate the block, and no entry contains a dash.

`@stone-js/mcp-dev` gains `pitfalls`, `renderPitfalls` and the `Pitfall` type, and `KnowledgeBase` gains `pitfalls`.
