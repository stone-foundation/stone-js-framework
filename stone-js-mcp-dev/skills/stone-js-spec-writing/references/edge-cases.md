# Questions that expose the cases a spec forgets

Ask these for each behavior in the Intent. A question with no answer is an open question, a question
with an answer is a rule or a criterion. Stop when a question stops producing new cases; do not pad.

## The shape of the input

- What if the field is missing? `null`? The wrong type (a number where text is expected)?
- What if it is empty, or only spaces? Are surrounding spaces kept or removed?
- What if the caller sends fields the feature does not know: ignored, or refused? (Decide, then say it
  in a rule. Silence lets one implementation store them and another reject them.)
- Is a list allowed to be empty? To have duplicates? Is its order meaningful?

## Limits and boundaries

- What is the limit (length, size, count, amount, date range)? Write the number.
- How is it counted: characters, bytes, items? Before or after trimming?
- Exactly at the limit is accepted, one past it is refused: two criteria.
- What are zero, one and negative?

## What the caller cannot decide

- Which fields does the system assign (id, owner, creation time, status, price, role)? A criterion
  sends them anyway and asserts they are ignored.
- What happens when the caller names someone else's record? Refused, or reported as not found? (The
  second hides that the record exists. Pick one on purpose.)

## Who may do it

- Does the feature need a caller to be known? Which permission? What does an anonymous caller get?
- Is a feature allowed for the owner only? Then there is a criterion for the owner and one for
  somebody else.

## Time, repetition and memory

- What if the same request arrives twice: two records, or one? Is the request safe to repeat?
- Are generated values unique (ids)? Is there an order between records?
- Does any behavior depend on what happened in an earlier request? Then the spec must say where that
  memory lives (a database, a cache, a queue). A Stone.js service keeps nothing between events, so a
  criterion that assumes memory without a named store is an open question.
- Does anything depend on the clock? Say which time and how a test can fix it.

## What a refusal looks like

- Where is the problem reported (which field, which place)? Is more than one problem reported at
  once?
- Can the reason be shown to the caller without leaking anything (a secret, another person's data)?
- What happens on an unexpected failure? The caller sees a generic failure and nothing internal.

## Other contexts

- Is the same behavior reached from a command, a queue message or a scheduled job, as well as from a
  request? The criteria stay the same, and the last section gets one mapping per context.
- Does the feature touch a screen? A criterion about what the form says before sending is a separate
  behavior from what the server answers.

## Numbers and non-functional wishes

- A performance or capacity wish without a number is not a criterion. Give the number and how it is
  measured, or write it under Non-goals.
