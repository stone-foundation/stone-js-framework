---
name: stone-js-spec-writing
description: Explains how to write the spec of a Stone.js feature before any code exists, the intent, the rules, numbered Given/When/Then acceptance criteria that are each observable as an event in and a response out, non-goals and open questions, in the format the spec-driven starter and its spec:check script read (specs/NNN-feature.md, criterion ids AC-1, AC-2). Holds the template, a checklist, two good and two bad criteria with the reason, and the questions that expose edge cases. Load when a feature is described in words, when asked to write, review, split or tighten a spec or acceptance criteria, when interviewing a person about what to build, or when a request is too vague to test.
---

# Writing a spec

A spec states what a feature must do, in a form a test can check. It is the durable artifact: the
schema, the tests and the code are derived from it and judged by it, and the spec changes in the
same pull request as the behavior it describes. The intent that lives only in a chat is lost.

Write the spec **before** the code, and never from the code. A criterion copied out of an
implementation records what the code happens to do, and every bug in it becomes a requirement.

Next skill: `stone-js-spec-driven` implements an accepted spec. `stone-js-review` verifies the result.

## Where a spec lives

- `specs/<NNN>-<feature>.md`, for example `specs/001-create-task.md`. `NNN` is a number that never
  changes, `<feature>` is a short slug.
- Its acceptance tests are `tests/acceptance/<feature>.spec.ts` (the slug without the number). The
  starter's `npm run spec:check` pairs the two by that name.
- A criterion is a heading `### AC-<n>: <behaviour in a few words>`. Ids are unique within a spec and
  are **never renumbered or reused**: a test, a review comment and a commit message cite them.
- `specs/README.md` and `specs/TEMPLATE.md` are not specs. If `AGENTS.md` exists, read it first.

## The job, in order

1. **Restate the intent** in one or two sentences, in the words of the person who wants it: who needs
   what and why. If you cannot, ask. Do not invent an intent.
2. **List the rules**: facts the feature always obeys (shapes, limits, defaults, what the caller
   cannot decide). Each rule must be something a criterion can break.
3. **Turn every behavior into one criterion**: the happy path, then each way it can be refused, then
   each boundary. One behavior per criterion. Walk the questions in `references/edge-cases.md`.
4. **Write the non-goals**: what a reader might assume is included and is not.
5. **Move every undecided thing to Open questions.** An open question is not a criterion: nothing is
   built or tested for it until someone answers and it becomes a rule or a criterion. Never answer
   one yourself to make the spec look finished.
6. **Map the outcomes to the context** in the last section: the status codes, body shapes and
   messages. This is the only place HTTP, a queue or a screen may be named.
7. **Read it back** against the checklist below, then set `Status: accepted` only when the person who
   wants the feature agrees.

Before promising a behavior the framework may not provide, call the MCP tool `stone_gaps`: it lists
what Stone.js does not yet provide and what to reach for instead. `stone_routes` shows the routes the
app already has, so a new spec does not duplicate one.

## The template

Copy it to `specs/<NNN>-<feature>.md`. It is the same file as `specs/TEMPLATE.md` of the starter.

```md template
# NNN: <feature name, in the user's words>

Status: draft | accepted | implemented

## Intent

One or two sentences, in the words of the person who wants this. Who needs what, and why.

## Rules

- A rule the feature always obeys, stated as a fact.
- Limits, defaults, what the caller can and cannot decide.

## Acceptance criteria

Each criterion has an id that never changes (`AC-1`, `AC-2`, ...), one behaviour, and is observable as
"an event goes in, a response comes out". Do not name HTTP, Lambda or a browser here unless the
feature really is about that context: the outcomes (created, refused) are mapped to a context in the
last section.

### AC-1: <the behaviour, in a few words>

- **Given** <the starting situation and the input>
- **When** <what the caller asks for>
- **Then** <what must be true of the answer, precisely enough to assert>

### AC-2: <the next behaviour>

- **Given** ...
- **When** ...
- **Then** ...

## Non-goals

What this feature deliberately does not do, so nobody adds it by accident.

## Open questions

Anything not decided yet. An open question is not a criterion: nothing is built or tested for it
until it is answered and moved into a rule or a criterion.

## How the outcomes are answered here

The mapping from the outcomes above to this application's context (status codes, body shapes).
```

`references/worked-spec.md` is a complete spec written in this format, with eight criteria.

## What a good criterion is

- **One behavior.** If the Then holds two independent facts, split it, so a failing test names the
  exact behavior that broke.
- **Observable as an event in and a response out.** The Given and the When describe the input, the
  Then describes the answer. Nothing inside the system (a method was called, a row was written) is a
  criterion: say what the caller can see.
- **Precise enough to assert.** Name the value, the limit, the field. "Reported against `title`" can
  be asserted. "Handled gracefully" cannot.
- **Platform free.** Write "refused", "created", "not found". The mapping section turns those into
  status codes. The same criteria then hold when the feature is also called from a command or a queue.
- **Boundaries are explicit.** Exactly at the limit is accepted, one over is refused: two criteria.
- **A refusal says where the problem is reported**, not only that there is one.
- **Stable.** A criterion that must change gets a new id and the old one is removed, never edited in
  place to mean something else.

### Two good criteria

```md criterion=good
### AC-4: a blank title is refused

- **Given** a title that is empty, or made only of spaces
- **When** a task is created with it
- **Then** the request is refused and the problem is reported against `title`
```

Good because it states one behavior, the input is concrete (empty, or only spaces), the outcome is
something a test can assert (refused, and where), and it names no protocol.

```md criterion=good
### AC-3: the caller cannot choose the id or the done flag

- **Given** a body that carries a `title` and also `id: "chosen-by-caller"` and `done: true`
- **When** a task is created with it
- **Then** the task is created, its `id` is not `chosen-by-caller` and its `done` is `false`
```

Good because it turns a security-relevant rule (the caller decides neither) into a case a test can
send, with the exact values, and states both what must happen and what must not.

### Two bad criteria

```md criterion=bad reason=vague
### AC-1: the API is fast and handles errors gracefully

- **Given** a user
- **When** the user uses the feature
- **Then** it should respond quickly and show a nice error
```

Bad because nothing in it can be asserted: "fast", "gracefully" and "nice" have no value, the Given
and the When describe nobody and nothing, and the Then is a wish ("should"). Replace each adjective
with a number or a field, or move the wish to Non-goals or Open questions.

```md criterion=bad reason=platform
### AC-2: a missing title answers 400

- **Given** a POST to `/tasks` with the header `Content-Type: application/json` and a body with no title
- **When** the request is sent
- **Then** the response has status 400 and a JSON error body
```

Bad because it names the transport (POST, a path, a header, a status, JSON) inside the behavior. The
criterion then breaks the day the feature is also reached from a command, and it fixes the status
before the mapping table has decided it (the project may answer a refusal with 422). Write the
behavior ("a missing title is refused and the problem is reported against `title`") and put 400 or
422 in the last section.

## Checklist before `Status: accepted`

- The Intent says who needs what and why, in one or two sentences, and a person agrees with it.
- Every rule is broken by at least one criterion, and every criterion rests on a rule or the intent.
- Each criterion has a unique id, three bullets in the order Given, When, Then, and one behavior.
- No criterion names HTTP, a status code, a path, a header, Lambda, a browser or a screen, unless the
  feature is about that context.
- No criterion uses a word that cannot be asserted: fast, nice, gracefully, properly, correctly,
  appropriate, robust, easy, as expected, should, etc.
- Each refusal says where the problem is reported.
- Each limit has its two boundary criteria (at the limit, one past it).
- What the caller must not decide (id, owner, timestamps, flags) has a criterion.
- Anything that needs memory between requests is an open question, not a criterion that assumes a
  store: a Stone.js service keeps nothing between two events (see the `stone-js` skill).
- Non-goals name what a reader would otherwise assume.
- The last section maps every outcome to a status and a body, or the context's equivalent.

## Forbidden shortcuts

- Do not write the spec after the code and call it a spec.
- Do not copy an implementation detail into a criterion (a field name that exists only because of a
  library, a call that happens).
- Do not decide an open question to finish faster. Ask, or leave it open and say so.
- Do not renumber, reuse or silently reword a criterion. Add a new id, remove the old one.
- Do not write a criterion that no event can observe.
- Do not set `Status: accepted` yourself when a person has not agreed.
- Do not name a framework command or an MCP tool that does not exist. The real tools are the ones
  `stone mcp` lists.

## Related

`stone-js-spec-driven` turns an accepted spec into a schema, tests and code. `stone-js-review` checks
the result against it. `stone-js-validation-and-errors` covers the refusals a spec describes, and
`stone-js-testing` the tests that prove each criterion.
