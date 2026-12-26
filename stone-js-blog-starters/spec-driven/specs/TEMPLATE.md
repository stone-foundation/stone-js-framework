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
