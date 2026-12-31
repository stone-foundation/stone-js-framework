# Changelog

## 0.8.21

### Patch Changes

- 7798535: fix(env): a read is cached with its options, so an earlier default no longer answers a later required read

  The cache key of `custom()` (and so of every getter built on it: `getString`, `getNumber`, `getEnum`, ...) was the variable name plus the source of the accessor. The options were not part of it. A variable read once with a default, `getString('X', { default: 'a' })` on an unset `X`, was served back as `'a'` to a later `getString('X', { optional: false })`, which should have thrown "Value for X is required.". The same held for a different default, a `format`, or other `enums`: the first read won, silently.

  The key now carries the normalized options, whatever the order of their properties. Reading a variable again with the same options is still served from the cache, and `clearCache()` still resets it. Reading it with other options is a new read.

  `getEnum` also wrote into the options object of its caller (it set `enums`, and in the array form `enums`, `default` and `optional`). It now works on a copy and leaves the caller's objects as they were.

  The separator of the cache key was a raw NUL byte in the source file. It is now written `\u0000`, so that git and grep read `Env.ts` as text. The key itself separates its parts the same way.

  An application that reads the same variable twice with different options will now get the second read's own result, where it used to get the first one's.

- bf98c36: fix(env): getObject reads values that hold colons, empty values, 1 and 0, and refuses a malformed entry with an EnvError

  `getObject` split each `key:value` entry with `split(':')` and kept the first two parts, so everything after the second colon was dropped: `url:https://example.com:8080` read as `{ url: 'https' }`, and a `host:port` value lost its port. An empty value (`prefix:`) was read through `Number('')` and became `0`. The values `1` and `0` were read as numbers and then overwritten as booleans, so `retries:1,port:0,count:10` read as `{ retries: true, port: false, count: 10 }`. An entry without a colon (`flag`, or the empty entry after a trailing separator) made `w.toLowerCase()` throw a `TypeError`.

  Each entry is now cut at its first colon only. An empty value stays `''`. Only `true` and `false` (any case) become booleans, so `1` and `0` stay numbers. An entry without a colon throws an `EnvError` that names the variable and does not repeat the entry.

  For an application that read `flag:1` as `true` and `flag:0` as `false`, those values are now the numbers `1` and `0`. Compare against the number, or write `true` and `false` in the variable.

- 5370946: fix(env): getEnum checks the value against its enumeration when a default is given

  `getEnum` only checked the value against the enumeration when the read was required. Giving a default (`getEnum('TIER', ['free', 'pro'], 'free')`, or `{ enums, default }`), or marking the read optional, switched the check off: with `TIER=gold` it returned `'gold'`, which is none of the values. The default is meant to answer a variable that is not set, not to excuse a value that is.

  A variable that is set is now checked in every case, and a value outside the enumeration throws the same `EnvError` it throws when there is no default (`Value for TIER must be one of: free,pro. Received: ...`, the value itself masked). A variable that is not set still returns its default, and one without a default is still refused as required.

  An application that relied on `getEnum` passing an unlisted value through now fails at startup on that value. That is what an enumeration is for. An empty value (`TIER=`) is a value like any other: refused, unless the enumeration lists `''`.

- 941265e: fix(env): reads are no longer cached for the life of the process, so two applications in one process each read their own environment

  `custom()` (and so every getter built on it: `get`, `getString`, `getNumber`, `getEnum`, ...) kept each validated value in a module-level cache that nothing but `clearCache()` emptied. That is state held by the process, not by the event or the application. Two applications booted one after the other in the same process (two `createTestApp()` calls, a dev server that reloads its modules) read their configuration through the same cache: the second one saw the environment of the first. Reading `process.env` directly saw the change, `getString('KEY')` did not.

  Every read now goes to the environment. Nothing is kept between two reads, so a change to `process.env` is seen by the next one, and a value that is parsed on each read (`getJson`, `getArray`, `getObject`) is a new object each time, which no caller can change under another.

  `clearCache()` is still exported, because a public export does not disappear in a patch. It does nothing, since there is nothing left to clear, and is marked `@deprecated`: remove the calls.

  A read costs one validation instead of a lookup after the first. A configuration (`defineConfig`) runs once per application, which is where a value belongs that an application reads at boot and keeps. Code that relied on a value staying fixed after `process.env` changed will now see the new value.

  The README of `@stone-js/env` taught the cache ("memoized for the lifetime of the process", call `clearCache()` between test cases): it now describes the reads as they are.

## 0.8.20

## 0.8.19

## 0.8.18

## 0.8.17

## 0.8.16

## 0.8.15

## 0.8.14

## 0.8.13

## 0.8.12

## 0.8.11

## 0.8.10

## 0.8.9

### Patch Changes

- 0629318: Point every README link at somewhere that exists.

  The per-module repositories were retired when the framework moved to a single one, so 36 links
  across 18 READMEs answered with a 404: the exact links a newcomer clicks first, "Contributing"
  and "API". The contributing guide now points at the monorepo, and the API reference at the
  published one.

  `docs/` was never a durable target either, retired repository or not: it is TypeDoc output, and
  every build begins by deleting it.

- f6d9fe4: fix(build): published declarations carry explicit `.js` extensions

  Our sources are bundler-style (extensionless relative imports) and `tsc` reproduces what they wrote. In a published ESM package with an `exports` map, a consumer on `moduleResolution: nodenext` cannot resolve those specifiers, so the types of everything they re-export become **invisible**. The reported symptom was misleading: `error TS2305: Module '"@stone-js/use-react"' has no exported member 'useContainer'`, which reads as "the hook does not exist" rather than "the module was not resolved". A pilot project hit it on `@stone-js/use-react` and worked around it with `moduleResolution: "bundler"`, which is right for bundled code but wrong for a pure Node ESM consumer.

  The shared build now rewrites relative specifiers in every emitted declaration (`<file>.js`, or `<dir>/index.js` for a directory), and the generated barrel emits them the same way. `@stone-js/use-view`, which carries its own rollup config, was wired to the same plugin.

  Verified across 635 declaration files: zero extensionless relative imports, and a `moduleResolution: nodenext` consumer importing `useContainer` / `useBlueprint` typechecks clean where it previously reported 138 errors. A `pnpm run check:dts` guard runs in CI right after the build so this cannot regress, including for a package that grows its own build config.

- a24b0c3: docs(env): explain the value cache and when to clear it

  A pilot project concluded that no purge function existed and that the cache defeated live configuration. Neither is true: `clearCache()` has always been exported, and `@stone-js/config-source`'s `envSource` reads `process.env` directly, so live reloads are unaffected. What was missing is the _why_: the README documented the function without ever stating that values read through `custom()` are memoized for the process lifetime, so nobody could tell when they needed it.

  A new Caching section states the semantics, shows the test-suite pattern (`clearCache()` after mutating `process.env`), and records that config sources bypass the cache.

## 0.8.8

## 0.8.7

## 0.8.6

## 0.8.5

## 0.8.4

## 0.8.3

## 0.8.2

## 0.8.1

All notable changes to the "Stone.js Env" extension will be documented in this file.

## Unreleased

## [0.1.2](https://github.com/stone-foundation/stone-js-env/compare/v0.1.1...v0.1.2) (2025-07-19)

### Bug Fixes

- enhance the API design of environment variable getter functions by allowing union default values ([#17](https://github.com/stone-foundation/stone-js-env/issues/17)) ([9486199](https://github.com/stone-foundation/stone-js-env/commit/9486199501b0be9c05bb2dec0206a375e897d705))

## [0.1.1](https://github.com/stone-foundation/stone-js-env/compare/v0.1.0...v0.1.1) (2025-06-12)

### Miscellaneous Chores

- migrate to stone-foundation, integrate sonar cloud and add security policy ([#12](https://github.com/stone-foundation/stone-js-env/issues/12)) ([0283565](https://github.com/stone-foundation/stone-js-env/commit/02835657738696736f726954b15653abb91b1109))

## [0.1.0](https://github.com/stone-foundation/stone-js-env/compare/v0.0.22...v0.1.0) (2025-05-17)

### Features

- replace validator by valibot and change the license to MIT ([3dd8789](https://github.com/stone-foundation/stone-js-env/commit/3dd8789a11a1ef26c64d9df7b509fe4a8a8b1e51))

## [0.0.22](https://github.com/stone-foundation/stone-js-env/compare/v0.0.21...v0.0.22) (2024-11-25)

### Miscellaneous Chores

- add custom env error ([acb3220](https://github.com/stone-foundation/stone-js-env/commit/acb3220b793d6c76b61b684191557738fd0bd7ab))

## [0.0.21](https://github.com/stone-foundation/stone-js-env/compare/v0.0.3...v0.0.21) (2024-11-16)

### Miscellaneous Chores

- fix package.json ([b9384c9](https://github.com/stone-foundation/stone-js-env/commit/b9384c9f2eaa1e1c01fd002559fef84ab6a88948))

## [0.0.3](https://github.com/stone-foundation/stone-js-env/compare/v0.0.2...v0.0.3) (2024-11-16)

### Miscellaneous Chores

- add rollup plugin to bundle types ([96dee2f](https://github.com/stone-foundation/stone-js-env/commit/96dee2f278491cb2869d6ae837fc4b816fbc34ce))

## [0.0.2](https://github.com/stone-foundation/stone-js-env/compare/v0.0.1...v0.0.2) (2024-11-12)

### Bug Fixes

- change license to Apache-2.0 ([37a77da](https://github.com/stone-foundation/stone-js-env/commit/37a77dabcf9e60aa15131ddccb5c50fcb98edf38))

## 0.0.1 (2024-11-12)

### Features

- implement Env ([68d3e4a](https://github.com/stone-foundation/stone-js-env/commit/68d3e4ab2ec2831173384d76775c5354ae7a0e70))
