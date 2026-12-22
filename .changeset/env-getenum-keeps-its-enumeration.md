---
"@stone-js/env": patch
---

fix(env): getEnum checks the value against its enumeration when a default is given

`getEnum` only checked the value against the enumeration when the read was required. Giving a default (`getEnum('TIER', ['free', 'pro'], 'free')`, or `{ enums, default }`), or marking the read optional, switched the check off: with `TIER=gold` it returned `'gold'`, which is none of the values. The default is meant to answer a variable that is not set, not to excuse a value that is.

A variable that is set is now checked in every case, and a value outside the enumeration throws the same `EnvError` it throws when there is no default (`Value for TIER must be one of: free,pro. Received: ...`, the value itself masked). A variable that is not set still returns its default, and one without a default is still refused as required.

An application that relied on `getEnum` passing an unlisted value through now fails at startup on that value. That is what an enumeration is for. An empty value (`TIER=`) is a value like any other: refused, unless the enumeration lists `''`.
