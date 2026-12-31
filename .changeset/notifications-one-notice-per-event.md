---
"@stone-js/notifications": patch
---

fix(notifications): two notices for one event fail at startup instead of one silently winning

A notice that names a domain event (`@Notice({ on })`) is subscribed to that key of the key router, which keeps one handler per key. Two different notices naming the same event therefore registered two handlers for one key, and the last one replaced the first. The application booted, the event arrived, and only the second notice was delivered. The first never ran, and nothing said so.

This is a mistake in the configuration, and it is now refused when the application starts. The error is a `NotificationConfigurationError` that names the event and every notice that claims it, by name and by class, and says what to do instead:

- Telling several people, or using several channels, is one notice. `recipients(event)` can answer several people, `notify(event, { recipient })` returns a body per channel, and the notice's `channels` lists them.
- Otherwise each notice gets its own event.

The same notice declared twice, for instance by its decorator and again with `defineNotice` in configuration, is one notice and is let through. The generic key routing of `@stone-js/router` is unchanged: there, the last handler registered for a key wins on purpose, which is how a key is overridden.

An application that declared two notices for the same event, and did not notice that only one of them ran, now has to merge them or give them distinct events. The README and the `on` option document the rule.

The new tests boot real applications with `createTestApp` (the kernel, the key router and this module) and drive them with events: two notices for one event refuse to start whichever way they were declared, two notices for two events and a notice declared twice start, and one notice reaches several people through several channels.
