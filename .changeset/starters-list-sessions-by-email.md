---
"@stone-js/starters": patch
---

fix(starters): `list-sessions --email` lists nothing for an email that matches no user

In `full-service-declarative` and `full-service-imperative`, `list-sessions --email nobody@example.test` found no user and then fell back to the unfiltered list: it printed the sessions of everybody, the opposite of what a filter on an email means. The command now lists the sessions of the user that the email names, nothing when no user has that email, and every session only when no email is given.

Each suite gains one test, red before (ten sessions listed instead of none) and green after. The helper of the command tests now also fails when a command printed no table at all, so an empty list is told apart from a command that did not finish.
