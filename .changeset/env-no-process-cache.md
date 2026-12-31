---
"@stone-js/env": patch
---

fix(env): reads are no longer cached for the life of the process, so two applications in one process each read their own environment

`custom()` (and so every getter built on it: `get`, `getString`, `getNumber`, `getEnum`, ...) kept each validated value in a module-level cache that nothing but `clearCache()` emptied. That is state held by the process, not by the event or the application. Two applications booted one after the other in the same process (two `createTestApp()` calls, a dev server that reloads its modules) read their configuration through the same cache: the second one saw the environment of the first. Reading `process.env` directly saw the change, `getString('KEY')` did not.

Every read now goes to the environment. Nothing is kept between two reads, so a change to `process.env` is seen by the next one, and a value that is parsed on each read (`getJson`, `getArray`, `getObject`) is a new object each time, which no caller can change under another.

`clearCache()` is still exported, because a public export does not disappear in a patch. It does nothing, since there is nothing left to clear, and is marked `@deprecated`: remove the calls.

A read costs one validation instead of a lookup after the first. A configuration (`defineConfig`) runs once per application, which is where a value belongs that an application reads at boot and keeps. Code that relied on a value staying fixed after `process.env` changed will now see the new value.

The README of `@stone-js/env` taught the cache ("memoized for the lifetime of the process", call `clearCache()` between test cases): it now describes the reads as they are.
