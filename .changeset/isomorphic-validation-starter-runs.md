---
"@stone-js/blog-starters": patch
---

fix(blog-starters): the `isomorphic-validation` starter answers instead of failing with a 500

The starter guarded `POST /tasks` with `validate({ body: NewTask })` as route middleware and read the body with `event.get('body')`. On 0.8.20 the middleware throws "Event is not bound" on every request, so the route answered 500 for a valid body and for an invalid one, and nothing in the starter could notice: its tests replaced the framework's decorators with no-ops, passed `validate` a stub and handed the controller a fake event.

The starter now does what the article teaches:

- `@Validation()` on the application and `{ validation: NewTask }` on the route; the handler reads `event.getMetadataValue('validatedBody')`, the parsed value, never `event.get(...)`, which a client can forge.
- The schema lives in its own file, `app/schemas.ts`, so the form imports it without importing the controller.
- Tasks are kept by a `TaskStore` backed by an array outside the class. The old `TaskService` held them in a field, and Stone.js rebuilds the container for each event, so a task created by one request was gone on the next.
- `ValidationErrorHandler` stays: it answers 422 with the issues keyed by source and field (`body.title`).
- `frontend/NewTaskForm.tsx` is the form from the article (`useService('validator')`, `validator.validate(NewTask, values)`). The README says plainly that the starter ships no page around it.
- `vite` is pinned to version 6 in `devDependencies`. A fresh `npm install` of Vitest pulls Vite 8, and `stone test` then fails every test with `Class decorators must be used with the 2023-11 decorators proposal`.
- `@stone-js/testing`, the peer packages of the modules in use and the test tooling are now declared in `package.json`.

The mocked tests are replaced by tests that boot the real application with `createTestApp` and assert status, headers and body: valid and invalid bodies, the 422 payload, stripped keys, a refused task not stored, tasks surviving between requests, a forged `validatedBody` ignored, and the form rendered in jsdom against the real container and the real API. Run against the previous application files, all 15 fail, while the six mocked tests they replace passed.
