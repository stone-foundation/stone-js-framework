---
"@stone-js/env": patch
---

fix(env): getObject reads values that hold colons, empty values, 1 and 0, and refuses a malformed entry with an EnvError

`getObject` split each `key:value` entry with `split(':')` and kept the first two parts, so everything after the second colon was dropped: `url:https://example.com:8080` read as `{ url: 'https' }`, and a `host:port` value lost its port. An empty value (`prefix:`) was read through `Number('')` and became `0`. The values `1` and `0` were read as numbers and then overwritten as booleans, so `retries:1,port:0,count:10` read as `{ retries: true, port: false, count: 10 }`. An entry without a colon (`flag`, or the empty entry after a trailing separator) made `w.toLowerCase()` throw a `TypeError`.

Each entry is now cut at its first colon only. An empty value stays `''`. Only `true` and `false` (any case) become booleans, so `1` and `0` stay numbers. An entry without a colon throws an `EnvError` that names the variable and does not repeat the entry.

For an application that read `flag:1` as `true` and `flag:0` as `false`, those values are now the numbers `1` and `0`. Compare against the number, or write `true` and `false` in the variable.
