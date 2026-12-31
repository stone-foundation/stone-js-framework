---
"@stone-js/use-react-native": patch
---

fix(use-react-native): `useScreens()` no longer loses a screen pushed before it subscribes

`useScreens()` read the stack when the component rendered and subscribed to it in an effect, and it never read the stack again once subscribed. A screen pushed between those two moments reached nobody: the stack held it, the component showed nothing, and nothing pushed afterwards would wake it up, because the next push only reports the stack as it is then.

That window exists in a real application. `registerRootComponent` mounts the root component while the adapter is still resolving the launch intent, and which of the two finishes first is the platform's to decide. When the intent won the race after the first render, `StoneNativeApp` and `StoneNativeStack` both stayed on their `fallback` for good, a splash screen that never ended. The `@stone-js/use-react-native/navigation` bundle carries its own copy of the hook, and it had the same defect.

The hook now reads the stack again right after it subscribes, so the launch screen is shown whichever finishes first. It keeps the same array when nothing moved, so the usual case does not render one more time. The same read also fixes a component that is handed a different stack: it used to keep showing the screens of the first one.

Nothing changes for an application: no new export, no signature change. An application that stayed on its splash screen on some launches should update.
