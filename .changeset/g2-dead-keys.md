---
"@stone-js/core": patch
"@stone-js/http-core": patch
"@stone-js/env": patch
"@stone-js/realtime": patch
---

refactor(core,http-core,env,realtime): remove the keys nothing read, and the two deprecations

A configuration key that a package declares and nothing reads is a promise the framework does not keep: setting it changes nothing, and the application learns so in production. Each key below was found by searching the sources for a reader, and each is gone from the defaults, the types, the documentation and the starters.

The two keys that were deprecated since 0.8 are removed rather than carried into 0.9: the 0.9 line is the one that freezes the contract.

### Breaking

- Before: `stone.timezone`, `stone.locale` and `stone.fallback_locale` were declared by the core blueprint. After: gone. The locale and the time zone of an application belong to `@stone-js/i18n`, under `stone.i18n`.
- Before: `stone.logger.useColors`. After: gone; the logger options that something reads (`level`, `useTimestamp`, `resolver`) stay.
- Before: `stone.http.hosts.trustedPattern`, `stone.http.hosts.onlySubdomain`, `stone.http.cache`, `stone.http.subdomain.offset` and `stone.http.files.extensions` were declared. After: gone. They looked like checks on the host or on the files of a request that were never made. `stone.http.hosts.trusted` and `stone.http.proxies` are unchanged.
- Before: `stone.http.body.defaultType`. After: gone. The type of a body is the one the request declares in its `Content-Type`, never one the application guesses.
- Before: the options type of `@stone-js/env` declared `tld` and `protocol`, which no read ever looked at. After: they are gone from the type; a call that passes them is a type error, and its behavior does not change.
- Before: `import { clearCache } from '@stone-js/env'`. After: no export. Nothing is kept between two reads of the environment, so there is nothing to clear.
- Before: `stone.realtime.url` (and `@Realtime({ url })`) was the address a browser connects to, and was deprecated in favor of `clientUrl`. After: `stone.realtime.clientUrl` (and `@Realtime({ clientUrl })`). A realtime client configured with only `url` is refused, with an error that says the key was renamed `stone.realtime.clientUrl`. A connection's own `url` (the address of its Redis) is unchanged.
