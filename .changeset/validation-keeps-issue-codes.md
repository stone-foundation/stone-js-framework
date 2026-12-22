---
"@stone-js/validation": patch
---

fix(validation): a failed validation keeps the code of the rule that failed

`ValidationIssue.code` is declared ("engine/rule code, e.g. `too_small`") and the Zod adapter fills it, but a Zod schema never reached that adapter. Zod 3.24+ and Zod 4 implement Standard Schema as well, and `resolveSchema` tried Standard Schema first. The Standard Schema adapter reads a path and a message and nothing else, so an error reached the application as an English sentence with no way to tell which rule produced it. Translating the failure for the caller of one request then took a process-wide hook on the engine, which a server answering several languages cannot use.

A schema that has `safeParse` is now read through `safeParse`, which hands over the `code`. A schema that only implements Standard Schema (Valibot, ArkType) is read as before, and so is a native Stone.js schema. `error.issues[n].code` is now `too_small`, `invalid_type`, `invalid_format` and so on for Zod, with the same path and message as before.

An asynchronous rule in a Zod schema (`.refine(async ...)`) still cannot be read by the synchronous validator. It used to raise a `ValidationError` saying so; it now raises the error Zod itself raises for a Promise met during a synchronous parse. Either way the value never passes unchecked.
