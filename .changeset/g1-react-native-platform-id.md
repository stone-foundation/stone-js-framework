---
"@stone-js/react-native-adapter": patch
---

refactor(react-native-adapter): the platform id is `react_native`, like every other platform id

`REACT_NATIVE_PLATFORM` was `'react-native'`, the only platform id written with a hyphen. Every other id (`node_http`, `node_console`, `aws_lambda_http`, `browser`, ...) uses an underscore, and a blueprint key or a platform-gated middleware that names a platform has to guess the spelling otherwise.

### Breaking

- Before: `stone.adapter.platform` was `'react-native'` on a React Native app. After: it is `'react_native'`. Read it through the exported constant (`REACT_NATIVE_PLATFORM`) and nothing changes for you; a literal `'react-native'` compared with the platform id, written by hand in an app or a module, must become `'react_native'`.
