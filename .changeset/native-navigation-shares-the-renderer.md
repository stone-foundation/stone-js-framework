---
"@stone-js/use-react-native": patch
---

fix(use-react-native): the `/navigation` entry shares the renderer's modules, so the README's root example runs

The first navigation example of the README, `registerRootComponent(() => <StoneNativeStack />)` with `StoneNativeStack` imported from `@stone-js/use-react-native/navigation`, failed at launch with "No screen stack yet".

The root component is mounted outside every event, so it has no service container and reaches the screen stack through the one the build phase publishes in a module variable (`currentStack`). The package is built as several bundles, and `dist/navigation.js` is one of them, so that `@react-navigation/native` stays optional. A bundle of its own inlines every module it imports: it carried a second copy of the hooks and of that module variable. The build phase filled the copy inside `dist/index.js`, which is the one `.` resolves to, and the navigator read the other one, which nothing ever filled. The test suite imports `src/`, where there is a single module, so it could not see it.

`dist/navigation.js` now imports what it needs from `./index.js` instead of carrying a copy: `useScreens` and `useScreenStack` are the renderer's own, and so is the state they read. The two entry points share one module in a bundler that resolves the package's `exports` and in one that does not, because the import is a path next to the file and not the package name. The same applies to `UseReactNativeError`: the navigator throws the class the main entry exports, so an `instanceof` on it recognises it. The exports of both entries are unchanged.

An application that mounts `StoneNativeStack` at the root, as the README shows, should update. An application that uses `StoneNativeApp`, from the main entry, was not affected.

The new test imports the built package through both entry points, as an application does, boots a real application with the router and the adapter, mounts the README's example, and checks that the README still contains it as written.
