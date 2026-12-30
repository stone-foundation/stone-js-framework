# Specs

A spec says what a feature must do, in a form a test can check. It is written before the code, it is
the reference a reviewer reads first, and it changes in the same pull request as the behaviour it
describes. If the spec and the code disagree, one of them is wrong, and the spec is where you decide which.

## What is in this folder

| File | What it is |
| --- | --- |
| `NNN-<feature>.md` | One spec per feature, numbered in the order they were written. `001-create-task.md` is the worked example. |
| `TEMPLATE.md` | Copy it to start a spec. |
| `openapi.json` | The public contract: what the application publishes about its routes. Generated, committed, reviewed. |

## How to write a spec

1. Copy `TEMPLATE.md` to `specs/<next number>-<feature>.md`. The feature name is what links the spec to its tests, see below.
2. Write the **intent** in the words of the person who wants the feature.
3. Write the **rules**: what is always true.
4. Write the **acceptance criteria**. One behaviour each, with an id that is never reused, in Given / When / Then form. Each one must be observable as "an event goes in, a response comes out", with an example precise enough to assert.
5. Say what the feature does **not** do, and what is **not decided yet**. An open question is not a criterion: nothing is built for it until it is answered.
6. Map the outcomes to this application's context in the last section (status codes, body shapes).

The `Status:` line at the top is for people: `draft` while the spec is discussed, `accepted` when it is agreed, `implemented` when the tests are green. The check does not read it: every spec in this folder is checked, so a spec whose tests are not written yet fails `npm run spec:check` until they are. That is deliberate: discuss a draft on a branch, and merge the spec together with its tests and its code.

A criterion describes behaviour, not implementation: "a blank title is refused", not "the schema has `min(1)`". It does not name HTTP, a queue or a screen unless the feature is really about that context. If you cannot write the example, the intent is not clear enough yet: that is the spec doing its job.

## How a spec is tied to its tests

The check `npm run spec:check` reads two things and compares them:

- **Criteria**: every heading in `specs/NNN-<feature>.md` that starts with an id, like `### AC-3: a blank title is refused`.
- **Tests**: every `it('AC-3: ...')` or `test('AC-3: ...')` in `tests/acceptance/<feature>.spec.ts`. The file name is the feature name of the spec, without its number. The title starts with the id.

It fails when a criterion has no test, when a test cites an id the spec does not define, when a test
has no id, when a cited test is skipped (`skip`, `todo`) or narrowed (`only`), when an id is defined
twice, or when a spec and its test file do not pair up. Ids are unique inside a spec. A retired id
stays retired: delete its criterion and its test together and do not give the number to something else.

Use one literal `it('AC-n: ...')` per criterion. The check reads the source, it does not run the tests, so a generated title (`it.each`) cannot be read.

## The order of work

1. **Spec**: write or change the criteria. Review the spec before anything else.
2. **Schema**: the shape of the data, in `app/schemas/`. It is the executable part of the spec.
3. **Tests first**: one acceptance test per criterion, in `tests/acceptance/`. Run them and watch them fail for the right reason.
4. **Code**: make them pass, nothing more.
5. **Verify**: `npm run typecheck`, `npm test`, `npm run spec:check`. If the public behaviour changed on purpose, `npm run contract:update` and read the diff of `openapi.json`.

## The reading order for a reviewer

Spec, then schema, then tests, then code. If the spec is right, the schema matches it and the tests
cover every criterion, the code is the least interesting part of the diff.

## What the checks do not do

They do not decide whether a criterion is the right one, and they do not find the cases nobody
thought of. A green run says the code does what the spec says. It does not say the spec is complete.
That part is still a conversation between people.
