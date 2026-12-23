---
"@stone-js/use-react-core": patch
---

fix(use-react-core): a link follows each navigation, also from a layout that stays mounted

0.8.20 moved the "is this link the current one" calculation into `useLink`. For a raw address (`href` or `to` as a string) it compared the link with `useEvent().pathname`. That event is the one the page was first rendered for, and a layout is mounted once, with the first event: when the application then navigates, Stone renders the new page into the layout's outlet and leaves the layout and its context as they were. The link of the first page stayed marked current, in the layout and in the pages, for the whole session. 0.8.19 followed the route live, with a subscription to the router's `ROUTED` event. A named link had the matching problem: its parameters were read from the route, which the router announces before it binds them, so they were the previous navigation's, or absent on the first one.

**Reproduced against the real router**, which announces a navigation with the event it carries and the route, before binding the route's parameters, and keeps one route object for every navigation that lands on it: a first announcement finds the parameters unbound ("Event is not bound"), the next one finds the previous navigation's (`{ id: '1' }` while navigating to `/notes/2`). A navigation from `/notes/1` to `/notes/2` is also one route, so the previous `useRoute()` found no state to update.

**Fix.** One subscription, `useLocation()`, now serves `useRoute()`, the new `usePathname()` and `useLink()`. It reads what the announcement carries, the route and the path of the event, which belong to that navigation, and it updates when either changes. A raw address is compared with the live path. A named link is compared by name, and a named link that names parameters by the path it points at (so `/notes/2` is not `/notes/1`, and a query or a fragment on the link changes nothing). The comparison is by path and not by the route's parameters, for the reason above. `useRoute()` now also updates on a navigation to the same route with other parameters, which its documentation already said.

**New exports.** `usePathname()`, the path the application is on, kept up to date (unlike `useEvent().pathname` inside a layout), and `useLocation()` with its `CurrentLocation` type, for a component that wants the route and the path together. A component that read the live path through its own subscription can use `usePathname()` instead.

**Why no test saw it.** The suites gave the link a router whose `on` is a function that never emits, so what a link says after a navigation was never exercised. The new suite drives the navigation in the router's order (announce, then bind, one route object) through a layout that stays mounted, and fails on the previous code: the first page's link stays marked, and the link to the first note stays marked after the second one is opened.
