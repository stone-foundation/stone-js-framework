/**
 * Compat
 *
 * No longer used. This starter once carried two shims here, for a release of `@stone-js/router` and
 * `@stone-js/realtime` that read the socket event the wrong way, so that no gateway method was called
 * and `connectionOf(event)` was always `undefined`. Both packages read it right now: the key router
 * needs no extractor, and `connectionOf` comes from `@stone-js/realtime`.
 *
 * Nothing imports this file. Delete it.
 */
export {}
