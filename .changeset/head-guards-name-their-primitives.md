---
"@stone-js/use-view": patch
"@stone-js/mcp-dev": patch
---

refactor(use-view): the head names the primitives it writes, so an object is never written by default

A head value that is an object with no string form was already left out, but the guard was written so that a static analyzer could not see it. The guards now list the primitives that have a string and hand an object that has a string form to a function that says so in its type. The same values give the same text. The platform name of the `stone check` finding about a missing adapter is guarded the same way.
