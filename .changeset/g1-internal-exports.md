---
"@stone-js/use-react": patch
"@stone-js/use-react-native": patch
"@stone-js/node-cli-adapter": patch
---

refactor(api): three internals leave the public barrel

`internalUseReactBlueprint`, `internalUseReactNativeBlueprint` and `STONE_BRAND_COLOR` were exported from the package index although nothing outside the package may rely on them: the first two assemble the package's own blueprint, the third is the CLI banner's colour. They are no longer reachable from the package entry point.

### Breaking

- Before: `import { internalUseReactBlueprint } from '@stone-js/use-react'`. After: not exported. Merge `useReactBlueprint`, or declare the options you need.
- Before: `import { internalUseReactNativeBlueprint } from '@stone-js/use-react-native'`. After: not exported. Merge `useReactNativeBlueprint`.
- Before: `import { STONE_BRAND_COLOR } from '@stone-js/node-cli-adapter'`. After: not exported.
