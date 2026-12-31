---
"@stone-js/env": patch
---

fix(env): a read is cached with its options, so an earlier default no longer answers a later required read

The cache key of `custom()` (and so of every getter built on it: `getString`, `getNumber`, `getEnum`, ...) was the variable name plus the source of the accessor. The options were not part of it. A variable read once with a default, `getString('X', { default: 'a' })` on an unset `X`, was served back as `'a'` to a later `getString('X', { optional: false })`, which should have thrown "Value for X is required.". The same held for a different default, a `format`, or other `enums`: the first read won, silently.

The key now carries the normalized options, whatever the order of their properties. Reading a variable again with the same options is still served from the cache, and `clearCache()` still resets it. Reading it with other options is a new read.

`getEnum` also wrote into the options object of its caller (it set `enums`, and in the array form `enums`, `default` and `optional`). It now works on a copy and leaves the caller's objects as they were.

The separator of the cache key was a raw NUL byte in the source file. It is now written `\u0000`, so that git and grep read `Env.ts` as text. The key itself separates its parts the same way.

An application that reads the same variable twice with different options will now get the second read's own result, where it used to get the first one's.
