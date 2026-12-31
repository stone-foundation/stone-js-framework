# Isomorphic validation

A Stone.js starter for **one schema, enforced by the API and reused by the form**: the recipe from
[One schema, validated on the backend and the form](https://stonejs.dev/blog/isomorphic-validation).

The shape of a task is written once, as a plain Zod value in `app/schemas.ts`:

```ts
export const NewTask = z.object({ title: z.string().min(1).max(120), done: z.boolean().optional() })
```

- **The API** names it on the route: `@Post('/', { validation: NewTask })`. The `@Validation()` module
  checks the body before your handler runs, so the handler can trust its input. A refused body
  answers **422** with every issue at once.
- **The form** checks its values with the same object, through the `validator` service that
  `@Validation()` registers, so a value the form accepts is a value the API accepts.

Any Standard Schema works (Zod, Valibot and the others that implement it); Zod is used here for
familiarity.

## What is in it

```
app/                         the API: what `stone dev` and `stone build` run
  schemas.ts                 the one schema, in a file of its own
  Application.ts             @Validation(), @Routing(), @NodeHttp(), @StoneApp()
  TaskController.ts          GET /tasks, POST /tasks with { validation: NewTask }
  TaskStore.ts               where tasks are kept (in memory, see "What it does not do")
  ValidationErrorHandler.ts  turns a ValidationError into a 422 with the issues
frontend/
  NewTaskForm.tsx            the form: same schema, `useService('validator')`
tests/
  tasks.spec.ts              the API, through the real kernel
  NewTaskForm.spec.tsx       the form in a DOM, wired to the real application
```

The form lives outside `app/` on purpose: it is not part of the API build. It imports the schema,
never the controller, so no backend code travels to the browser with it.

## Run it

```bash
npm install
npm run dev          # http://localhost:8080 (set PORT to change it)
```

```bash
# accepted: 201, the parsed task (keys the schema does not declare are stripped)
curl -i -X POST localhost:8080/tasks -H 'content-type: application/json' -d '{"title":"Write docs","admin":true}'
# {"id":1,"title":"Write docs","done":false}

# refused: 422, every issue at once, keyed by source and field
curl -i -X POST localhost:8080/tasks -H 'content-type: application/json' -d '{"title":5,"done":"yes"}'
# {"message":"The given data failed validation.","errors":{"body.title":["Invalid input: expected string, received number"],"body.done":["Invalid input: expected boolean, received string"]}}

curl localhost:8080/tasks
```

The messages come from Zod and read as Zod words them. To run the built server instead:

```bash
npm run build
npm run preview      # stone preview dist/server.mjs
```

## Test it

```bash
npm test
```

Nothing is mocked. `createTestApp()` boots the real application in memory, discovers `app/**` the way
the build does, and each test sends a real event through the kernel and asserts the status, the
headers and the body:

- a valid body answers 201 and a stripped, completed task;
- an empty title, a title of 121 characters, a wrong type and a missing body answer 422 with the issues;
- a refused task is not stored, and the tasks survive from one request to the next;
- a client that sends `validatedBody` in the body or the query is refused with a 422 (issue code
  `reserved`), and the handler reads `event.getMetadataValue('validatedBody')`, never `event.get(...)`;
- the form, rendered in jsdom with the `validator` service of the real application, shows the
  schema's message and sends nothing for an empty title, and sends a value the real API accepts.

## The form

`frontend/NewTaskForm.tsx` is the component from the article. This starter does not ship a web page
around it: the API stays a service, and the form is a component you mount in your React application,
which calls this API:

1. In the React application, add `@Validation()` to the application class, so `useService('validator')` resolves.
2. Share `app/schemas.ts` with it (a copy, a workspace package: it is a plain value) and import it as `NewTaskForm` does.
3. Render `<NewTaskForm onCreated={...} />`. It posts to `/tasks`: serve both from one origin or put a proxy in front.

If one application is both the API and the React application (`@UseReact()` next to the controller), a
client that sends `accept: application/json` still gets the JSON of its 422; a browser navigation gets
the HTML error page.

## What it does not do

- **The form check is a convenience, the route is the guard.** Anyone can send a request without going through your form.
- **Tasks are kept in the memory of the process.** Stone.js keeps nothing between two events, so a task cannot live in a service or a controller field; it lives in `TaskStore`, which this starter backs with an array so there is nothing to provision. It is lost on restart and not shared between instances. Replace the body of `add` and `all` with your database; the controller, the schema and the tests do not change.
- **Validation is synchronous.** A schema with an async rule is refused: Zod raises its own error for a Promise met during a synchronous parse, so the value never passes unchecked. A check that needs a lookup belongs in your service.
- **It checks shape, not meaning.** Whether a user may create a task is a different question for a different layer.
- **It renders nothing for you.** You decide how issues appear in the form.

## Good to know

- `vite` is pinned to version 6 in `devDependencies`. A fresh install of Vitest pulls Vite 8, where `stone test` cannot select the decorator form Stone.js needs, and every test fails with `Class decorators must be used with the 2023-11 decorators proposal`.
- `npm run build` prints Rollup warnings about `@__PURE__` comments inside Zod. They are harmless.
- `experimentalDecorators` is `true` in `tsconfig.json` on purpose: the published decorator signatures are typed that way. `stone test` and the build set the runtime semantics themselves.

## Learn more

- [Validation](https://stonejs.dev/docs/extensions/validation): schemas by name, the other places a schema can be declared, the `validator` service.
- [Error handling](https://stonejs.dev/docs/essentials/errors): turning an error into a response.
- [OpenAPI](https://stonejs.dev/docs/extensions/openapi): the same schemas feed the public contract.
