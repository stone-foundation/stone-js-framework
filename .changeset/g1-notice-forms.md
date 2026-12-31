---
"@stone-js/notifications": patch
---

refactor(notifications): `defineNotice` takes `isClass` and `isFactory` in its options, like every other `define*`

`defineNotice(module, options, isClass)` was the only helper that took the form of the module as a third positional boolean. It now reads `isClass` and `isFactory` from the options, so a notice can be a class, a factory or a function, as everywhere else. The positional form still works and is marked `@deprecated`; it is removed in 1.0.0.

A factory notice is called with the container, a function notice is used as it is. `NoticeDeclaration` gains `isFactory`, and the registry honours it.

### Breaking

- Before: `defineNotice(WelcomeNotice, { name: 'welcome' }, true)`. After: `defineNotice(WelcomeNotice, { name: 'welcome', isClass: true })`. The old call keeps working for now, and the editor shows it as deprecated.
