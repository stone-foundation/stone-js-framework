---
"@stone-js/use-react-native": patch
---

fix(use-react-native): `StoneNativeStack` shows the screen Stone pushed

`StoneNativeStack` declared one `<Stack.Screen>` per screen of Stone's stack and nothing else. A native stack navigator does not move when its list of declared screens grows: declaring a screen says that it exists, and the navigator's own state decides which one is on display, which only changes when an action is dispatched. So the application launched on its first screen and stayed there. A `navigate('/tasks')` resolved the route, ran its loader, put the screen on Stone's stack, and the user kept looking at the home screen. Only a reset showed the new screen, by accident: the navigator starts again from its first declared screen when it is left with none.

The component now asks the navigator for the screen on top of Stone's stack, by name, every time it changes (`navigate(key, undefined, { pop: true })` on a container reference): a `push`, a `replace`, a `reset` and a `goBack` all end with the right screen on display, and a screen already in the navigator is gone back to instead of being stacked a second time. It also does so once the container is ready, for a screen that was already there at launch (a deep link opening a page on top of the home page). What Stone removed needs no action, because the navigator drops a route whose screen is no longer declared. A swipe back is unchanged: it is reported to Stone, and the navigator is already where Stone then is.

Nothing changes in what an application writes: `StoneNativeStack` takes the same options.

An application that uses `StoneNativeStack` should update: until it does, navigation from a screen changes Stone's stack and not the display.
