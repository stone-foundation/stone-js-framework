---
"@stone-js/use-react-native": patch
---

fix(use-react-native): the native navigator reaches the stack the build published

`StoneNativeStack`, the root navigator the README recommends, threw "No screen stack yet" on a device after the build had published the stack. Reported against 0.8.20 by a large product built with Stone.js, and reproduced from the published tarball.

**Cause.** The navigator is a bundle of its own, `dist/navigation.js`, so that `@react-navigation/native` and its native dependencies stay optional. A bundle is a copy: `currentStack` was compiled into it a second time, with its own `let current`. The build phase calls `setCurrentScreenStack` from the renderer bundle (`dist/index.js`), so only that copy was ever filled, and the navigator, mounted at the root where there is no event and so no container, read the empty one. Inside a screen the container answers, which is why only the root failed.

**Fix.** The stack is kept under a `Symbol.for` registry key instead of a variable of the module, so every copy of the module reaches the one stack: the navigator's bundle, and a second installed copy of the package too. The public surface is unchanged.

**Why no test saw it.** Every suite loaded the source once, as one module graph, and most gave the navigator a context above it, so the root case never ran across two copies. The new suite loads the module twice with the registry reset in between, which is what two bundles are, and mounts the navigator at the root with no context. Both new failing cases reproduced the production error before the change. The same scenario run against the `dist` of the published 0.8.20 throws "No screen stack yet", and against the rebuilt `dist` it renders.
