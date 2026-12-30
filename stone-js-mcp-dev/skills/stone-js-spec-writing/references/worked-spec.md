# A complete spec, in the template's format

This is `specs/001-create-task.md` of the spec-driven starter. Read it for the level of precision:
each criterion is one behavior, concrete enough to assert, and free of any protocol until the last
section.

```md worked-spec
# 001: Create a task

Status: implemented

## Intent

A person who keeps a to-do list wants to add a task by giving it a title, and to get back the task
exactly as the system will remember it. A title that cannot be a task is refused with a reason the
person can act on, never accepted half way.

## Rules

- A task has an `id`, a `title` and a `done` flag.
- The title is required, is text, and has at least one visible character once surrounding spaces are removed.
- The title is at most 120 characters, counted after the surrounding spaces are removed.
- The system assigns the `id`. A new task is never done. The caller decides neither.
- Anything the caller sends that is not a `title` is ignored, not stored and not an error.
- Creating a task changes nothing else and keeps nothing in memory between two requests.

## Acceptance criteria

### AC-1: a valid title creates a task

- **Given** the title `Write the spec`
- **When** a task is created with it
- **Then** the task is created and returned with that title, `done` set to `false` and a non-empty `id`

### AC-2: surrounding spaces are removed from the title

- **Given** the title `  Write the spec  `
- **When** a task is created with it
- **Then** the returned title is `Write the spec`

### AC-3: the caller cannot choose the id or the done flag

- **Given** a body that carries a `title` and also `id: "chosen-by-caller"` and `done: true`
- **When** a task is created with it
- **Then** the task is created, its `id` is not `chosen-by-caller` and its `done` is `false`

### AC-4: a blank title is refused

- **Given** a title that is empty, or made only of spaces
- **When** a task is created with it
- **Then** the request is refused and the problem is reported against `title`

### AC-5: a missing or non-text title is refused

- **Given** a body with no `title`, or with a `title` that is a number
- **When** a task is created with it
- **Then** the request is refused and the problem is reported against `title`

### AC-6: a title of exactly 120 characters is accepted

- **Given** a title of 120 characters
- **When** a task is created with it
- **Then** the task is created with that full title

### AC-7: a title longer than 120 characters is refused

- **Given** a title of 121 characters
- **When** a task is created with it
- **Then** the request is refused and the problem is reported against `title`

### AC-8: two tasks never share an id

- **Given** two requests carrying the same valid title
- **When** a task is created for each
- **Then** the two returned ids are different

## Non-goals

- Listing, reading, updating or deleting tasks. They are other features, each with its own spec.
- Storing the task. This feature returns the task it creates. Where tasks are kept is an application
  decision (see the open questions).
- Who is allowed to create a task. There is no authentication in this starter.

## Open questions

- Where are tasks stored, and by whom? The answer decides the next spec (`002-list-tasks`). Until it
  is decided, nothing in this feature may keep tasks in memory.
- Are two tasks with the same title allowed? Today nothing forbids it, and AC-8 assumes it.

## How the outcomes are answered here

This application is reached over HTTP, so the outcomes above are answered like this. The contract in
`openapi.json` publishes the same table in machine-readable form.

| Outcome | Status | Body |
| --- | --- | --- |
| created | 201 | the task as JSON: `{ "id": string, "title": string, "done": boolean }` |
| refused | 422 | `{ "message": string, "errors": { "<where>": ["<reason>", ...] } }` where `<where>` is `body.title` for a problem with the title |
```

Notice what the spec does and does not do:

- The rules and the criteria never say HTTP. The table at the end is the only place that does.
- Each boundary has its own criterion (AC-6 and AC-7), and what the caller must not decide has one
  (AC-3).
- What is not decided (where tasks are stored) is an open question, and the rule "keeps nothing in
  memory" stops anyone from deciding it by accident.
